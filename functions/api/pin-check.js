// Cloudflare Pages Function: secure PIN access gate.
// The PIN value lives ONLY in the HM_PIN Pages Secret — never in any client code.
// A valid GET/POST sets an HttpOnly session cookie so the PIN is not re-entered
// on refresh / navigation. Wrong attempts are rate-limited per visitor IP.

const COOKIE = 'hm_access';
// v2 invalidates every session cookie minted under the old namespace, so a
// lingering 30-day cookie can no longer keep the gate auto-open.
const SESSION_NAMESPACE = 'hostel-memories-pin-session-v2';
const FAIL_MAX = 5;          // wrong attempts before a cooldown lockout
const COOLDOWN_MS = 60000;   // lockout window

// In-memory rate-limit state.
const attempts = new Map();

function visitorIp(req) {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return cf;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

// Deterministic, verifiable session token = HMAC-SHA256(key=PIN, msg=namespace).
async function sessionToken(pin) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(pin), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(SESSION_NAMESPACE));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}

async function handle(req, env) {
  const pin = env && env.HM_PIN;
  if (!pin) return json({ error: 'server misconfigured' }, 500);

  const ip = visitorIp(req);

  // GET: does this visitor already hold a valid session?
  if (req.method === 'GET' || req.method === 'HEAD') {
    const raw = req.headers.get('cookie') || '';
    const m = raw.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
    const got = m ? m[1].toLowerCase() : '';
    const expected = got ? await sessionToken(pin) : '';
    const ok = !!got && got === expected;
    return json(ok ? { unlocked: true } : { unlocked: false });
  }

  if (req.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405, { allow: 'GET, POST' });
  }

  // Rate limit (enforce cooldown window first).
  const now = Date.now();
  const rec = attempts.get(ip) || { count: 0, until: 0 };
  if (now < rec.until) {
    return json({ locked: true, retryIn: Math.ceil((rec.until - now) / 1000) }, 429);
  }

  let body = {};
  try { body = await req.json(); } catch { /* treat as empty */ }
  const guess = String((body && body.pin) || '').trim();

  if (guess.length !== 4 || guess !== pin) {
    rec.count += 1;
    if (rec.count >= FAIL_MAX) { rec.until = now + COOLDOWN_MS; rec.count = 0; }
    attempts.set(ip, rec);
    return json({ unlocked: false });
  }

  // Success: clear failures, mint the session cookie.
  attempts.delete(ip);
  const token = await sessionToken(pin);
  return json(
    { unlocked: true },
    200,
    {
      'set-cookie':
        `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    },
  );
}

// Cloudflare Pages Functions routing: onRequest or onRequestGet/onRequestPost
export async function onRequest(context) {
  return handle(context.request, context.env);
}

// Also keep default export for compatibility
export default async function pinCheck(req, env) {
  return handle(req, env);
}
