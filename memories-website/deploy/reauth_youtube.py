#!/usr/bin/env python3
"""
One-shot YouTube OAuth re-auth helper.

Why this exists:
  The YouTube auto-sync fails with
  `google.auth.exceptions.RefreshError: invalid_grant: Token has been expired or revoked`.
  The OAuth *refresh token* in the GitHub secret YOUTUBE_REFRESH_TOKEN was revoked on
  Google's side (Google revokes stale/idle refresh tokens). No code can refresh a
  revoked token — it needs a one-time re-authorization in your Google account.

What this script does:
  1. Starts a tiny local HTTP server and prints a Google consent URL.
  2. You open that URL, sign in, and click Authorize.
  3. Google redirects to localhost with a fresh code; the server catches it.
  4. Exchanges the code for a NEW refresh token and proves it refreshes.
  5. Saves it to the local DB and writes it to a plain file for you to copy.

You then paste that token into GitHub:  Settings -> Secrets -> YOUTUBE_REFRESH_TOKEN.
(We don't auto-push to GitHub: this PAT can't fetch the repo's secrets public key,
 so the API write is blocked. Manual paste is the reliable path.)

Security: client_id/secret are never printed. Run with:  python -I reauth_youtube.py
"""
import json
import os
import sqlite3
import sys
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
CLIENT_SECRET_FILE = os.path.join(HERE, "client_secret.json")
DB_FILE = os.path.join(HERE, "youtube_tokens.db")
TOKEN_OUT = os.path.join(HERE, "youtube_refresh_token.txt")
SCOPE = "https://www.googleapis.com/auth/youtube.readonly"
# MUST match the registered redirect URI in client_secret.json exactly,
# or Google rejects the flow with redirect_uri_mismatch.
PORT = int(os.environ.get("PORT", "5000"))
CALLBACK_PATH = "/api/youtube/callback"
TOKEN_URI = "https://oauth2.googleapis.com/token"

state = {"code": None, "error": None}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == CALLBACK_PATH:
            q = urllib.parse.parse_qs(parsed.query)
            if "code" in q:
                state["code"] = q["code"][0]
                body = "YouTube connected successfully. You can close this tab."
            else:
                state["error"] = q.get("error", ["unknown"])[0]
                body = f"OAuth error: {state['error']}"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(
                f"<html><body style='font-family:sans-serif;text-align:center;padding-top:60px'>"
                f"<h2>{body}</h2><p>Return to the terminal — it continues automatically.</p></body></html>".encode()
            )
            return
        self.send_response(404)
        self.end_headers()


def verify_refresh(refresh_token, client_id, client_secret):
    """Prove the new refresh token can actually mint an access token."""
    params = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": refresh_token,
        "client_id": client_id,
        "client_secret": client_secret,
    }).encode()
    req = urllib.request.Request(
        TOKEN_URI, data=params,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST")
    with urllib.request.urlopen(req, timeout=40) as r:
        d = json.loads(r.read().decode())
    return bool(d.get("access_token"))


def save_local_db(refresh_token, client_id, client_secret):
    conn = sqlite3.connect(DB_FILE)
    conn.execute("CREATE TABLE IF NOT EXISTS tokens "
                 "(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)")
    creds_json = json.dumps({
        "refresh_token": refresh_token,
        "client_id": client_id,
        "client_secret": client_secret,
        "token_uri": TOKEN_URI,
        "scopes": [SCOPE],
    })
    now = datetime.now(timezone.utc).isoformat()
    conn.execute("INSERT OR REPLACE INTO tokens (key,value,updated_at) VALUES ('creds',?,?)",
                 (creds_json, now))
    conn.commit()
    conn.close()


def main():
    with open(CLIENT_SECRET_FILE) as f:
        web = json.load(f)["web"]
    client_id, client_secret = web["client_id"], web["client_secret"]

    # prompt=consent forces Google to issue a fresh refresh token.
    params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": f"http://localhost:{PORT}{CALLBACK_PATH}",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
    })
    auth_url = f"https://accounts.google.com/o/oauth2/auth?{params}"

    server = HTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    print("\n" + "=" * 70)
    print("STEP 1 — OPEN THIS LINK IN YOUR BROWSER AND AUTHORIZE (Google login).")
    print("=" * 70)
    print(auth_url)
    print(f"\nWaiting at http://localhost:{PORT}{CALLBACK_PATH} ... (Ctrl-C to cancel)")

    deadline = time.time() + 300
    while not state["code"] and not state["error"] and time.time() < deadline:
        time.sleep(0.5)

    if state["error"]:
        sys.exit(f"OAuth error during authorize: {state['error']}")
    if not state["code"]:
        sys.exit("Timed out waiting for authorization. Re-run and finish the browser step.")

    server.shutdown()
    print("\nGot authorization code. Exchanging for refresh token ...")

    token_payload = urllib.parse.urlencode({
        "code": state["code"],
        "grant_type": "authorization_code",
        "client_id": client_id,
        "client_secret": client_secret,
        "redirect_uri": f"http://localhost:{PORT}{CALLBACK_PATH}",
    }).encode()
    req = urllib.request.Request(TOKEN_URI, data=token_payload,
                                headers={"Content-Type": "application/x-www-form-urlencoded"},
                                method="POST")
    with urllib.request.urlopen(req, timeout=40) as r:
        tok = json.loads(r.read().decode())

    refresh_token = tok.get("refresh_token")
    if not refresh_token:
        sys.exit("Google did not return a refresh_token. Make sure you clicked Authorize on the consent screen.")

    print("Verifying the new refresh token can refresh ...")
    if not verify_refresh(refresh_token, client_id, client_secret):
        sys.exit("New refresh token failed verification — something is off. Re-run.")
    print("Refresh token verified OK.")

    save_local_db(refresh_token, client_id, client_secret)
    with open(TOKEN_OUT, "w") as f:
        f.write(refresh_token + "\n")

    print("\n" + "=" * 70)
    print("STEP 2 — PASTE THIS TOKEN INTO GITHUB.")
    print("  Go to:  repo -> Settings -> Secrets and variables -> Secrets")
    print("  Edit:   YOUTUBE_REFRESH_TOKEN")
    print("  Value:  " + refresh_token)
    print(f"  (also written to {TOKEN_OUT})")
    print("=" * 70)
    print("\nAfter saving the secret, trigger 'YouTube Sync' from GitHub Actions")
    print("(or tell me and I'll dispatch it). It should go green.")
    print("\nDONE. The token auto-refreshes going forward. If it stalls again after a long")
    print("idle period Google may have revoked it — just re-run this script.")


if __name__ == "__main__":
    main()
