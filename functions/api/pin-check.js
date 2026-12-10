// Cloudflare Pages Function: secure PIN access gate.
// The PIN value lives ONLY in the HM_PIN Pages Secret — never in any client code.
// A valid GET/POST sets an HttpOnly session cookie so the PIN is not re-entered
// on refresh / navigation. Wrong attempts are rate-limited per visitor IP.

const COOKIE = 'hm_access';
const SESSION_NAMESPACE = 'hostel-memories-pin-session-v1';
const FAIL_MAX = 5;          // wrong attempts before a cooldown lockout
const COOLDOWN_MS = 60000;   // lockout window
const SESSION_TTL_S = 30 * 24 * 60 * 60; // 30 days

// In-memory rate-limit state. Note (documented limitation): Pages Functions
// isolates are not shared, so this counter resets on a cold start and is not
// global across the fleet. It still enforces a per-visitor cooldown in the
// common warm-isolate case. Upgrade to a KV binding for globally strict limits.
const attempts = new Map();

function visitorIp(req) {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return cf;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

// Deterministic, verifiable session token = HMAC-SHA256(key=PIN, msg=namespace).
// No plaintext PIN is ever stored or sent; the server can recompute and match.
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
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export default async function pinCheck(req, env) {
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
        `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_S}; HttpOnly; Secure; SameSite=Lax`,
    },
  );
}
