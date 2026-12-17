// Acme: a tiny mock OAuth 2.0 provider for the demo.
//
// It behaves like a strict real-world provider:
//   - Access tokens expire after ACCESS_TTL seconds.
//   - Refresh tokens ROTATE. Every refresh returns a new refresh token and the old one stops working.
//   - Reusing an old refresh token is treated as a stolen token: the whole token family is revoked,
//     so even the newest refresh token stops working (the "dead connection" you see at the end of `npm run naive`).
//   - Refreshes take REFRESH_LATENCY_MS, like a real network call, which is what opens the race window.
//
// Not a real auth server. No persistence, no security. Demo use only.

import express from "express";
import { randomBytes } from "node:crypto";

const PORT = Number(process.env.PORT ?? 4000);
const ACCESS_TTL = Number(process.env.ACCESS_TTL ?? 120); // seconds
const REFRESH_LATENCY_MS = Number(process.env.REFRESH_LATENCY_MS ?? 250);
const CLIENT_ID = process.env.CLIENT_ID ?? "acme-demo";
const CLIENT_SECRET = process.env.CLIENT_SECRET ?? "acme-secret";

type Family = { id: string; revoked: boolean };
type RefreshRecord = { family: Family; used: boolean };
type AccessRecord = { family: Family; expiresAt: number };

const refreshTokens = new Map<string, RefreshRecord>();
const accessTokens = new Map<string, AccessRecord>();
const authCodes = new Map<string, { redirectUri: string }>();

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

const token = (prefix: string) => `${prefix}_${randomBytes(4).toString("hex")}`;
const short = (t: string) => t; // tokens are already short enough to read on screen
const time = () => new Date().toISOString().slice(11, 19);
const log = (msg: string) => console.log(`${c.dim(time())} ${c.bold("[acme]")} ${msg}`);

function issuePair(family: Family) {
  const access = token("at");
  const refresh = token("rt");
  accessTokens.set(access, { family, expiresAt: Date.now() + ACCESS_TTL * 1000 });
  refreshTokens.set(refresh, { family, used: false });
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    refresh_token: refresh,
  };
}

function newFamily(): Family {
  return { id: token("fam"), revoked: false };
}

function clientIsValid(req: express.Request): boolean {
  let id = req.body?.client_id;
  let secret = req.body?.client_secret;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Basic ")) {
    const [u, p] = Buffer.from(auth.slice(6), "base64").toString().split(":");
    id = decodeURIComponent(u ?? "");
    secret = decodeURIComponent(p ?? "");
  }
  return id === CLIENT_ID && secret === CLIENT_SECRET;
}

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// --- Authorization code flow (used by Prismatic's OAuth 2.0 connection) ---

app.get("/oauth/authorize", (req, res) => {
  const { client_id, redirect_uri, state } = req.query as Record<string, string>;
  if (client_id !== CLIENT_ID || !redirect_uri) {
    res.status(400).send("Unknown client or missing redirect_uri");
    return;
  }
  res.send(`<!doctype html>
<html><head><title>Acme: authorize</title>
<style>body{font-family:system-ui;background:#101017;color:#eee;display:grid;place-items:center;height:100vh;margin:0}
.card{background:#1b1b26;padding:32px 40px;border-radius:12px;max-width:380px}
button{background:#60cdd6;border:0;padding:10px 18px;border-radius:8px;font-size:15px;cursor:pointer}</style></head>
<body><div class="card"><h2>Acme</h2><p>Allow this integration to read your widgets?</p>
<form method="post" action="/oauth/authorize">
<input type="hidden" name="redirect_uri" value="${encodeURI(redirect_uri)}">
<input type="hidden" name="state" value="${encodeURIComponent(state ?? "")}">
<button type="submit">Allow</button></form></div></body></html>`);
});

app.post("/oauth/authorize", (req, res) => {
  const redirectUri = decodeURI(req.body.redirect_uri);
  const state = decodeURIComponent(req.body.state ?? "");
  const code = token("code");
  authCodes.set(code, { redirectUri });
  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (state) url.searchParams.set("state", state);
  log(`authorized, issued ${code}`);
  res.redirect(url.toString());
});

// --- Token endpoint ---

app.post("/oauth/token", async (req, res) => {
  if (!clientIsValid(req)) {
    res.status(401).json({ error: "invalid_client" });
    return;
  }

  const grant = req.body.grant_type;

  if (grant === "authorization_code") {
    const code = authCodes.get(req.body.code);
    if (!code) {
      res.status(400).json({ error: "invalid_grant", error_description: "unknown code" });
      return;
    }
    authCodes.delete(req.body.code);
    const pair = issuePair(newFamily());
    log(`code exchanged → ${short(pair.access_token)} / ${short(pair.refresh_token)}`);
    res.json(pair);
    return;
  }

  if (grant === "refresh_token") {
    const presented: string = req.body.refresh_token;
    // Simulate a real network round trip. This is the window where the race happens.
    await new Promise((r) => setTimeout(r, REFRESH_LATENCY_MS));

    const record = refreshTokens.get(presented);
    if (!record) {
      log(c.red(`refresh FAILED  ${short(presented)} is not a known refresh token`));
      res.status(400).json({ error: "invalid_grant", error_description: "unknown refresh token" });
      return;
    }
    if (record.family.revoked) {
      log(c.red(`refresh FAILED  ${short(presented)} belongs to a revoked token family`));
      res.status(400).json({ error: "invalid_grant", error_description: "token family revoked" });
      return;
    }
    if (record.used) {
      // Reuse detection: assume the token was stolen and revoke everything in the family.
      record.family.revoked = true;
      log(c.red(`refresh REUSED  ${short(presented)} was already used, revoking the whole token family`));
      res.status(400).json({ error: "invalid_grant", error_description: "refresh token already used" });
      return;
    }

    record.used = true;
    const pair = issuePair(record.family);
    log(c.green(`refresh ok      ${short(presented)} → ${short(pair.refresh_token)}`));
    res.json(pair);
    return;
  }

  res.status(400).json({ error: "unsupported_grant_type" });
});

// --- Protected API ---

app.get("/api/widgets", (req, res) => {
  const auth = req.headers.authorization ?? "";
  const presented = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const record = accessTokens.get(presented);
  if (!record || record.expiresAt < Date.now()) {
    res
      .status(401)
      .set("WWW-Authenticate", 'Bearer error="invalid_token"')
      .json({ error: "invalid_token" });
    return;
  }
  res.json({
    widgets: [
      { id: 1, name: "Sprocket" },
      { id: 2, name: "Flange" },
      { id: 3, name: "Gizmo" },
    ],
  });
});

// --- Demo helpers (used by the local scripts, not part of a real provider) ---

// Pretend a user already connected: hand back a fresh token pair in a new family.
app.post("/dev/connect", (_req, res) => {
  const pair = issuePair(newFamily());
  log(c.yellow(`new connection   ${short(pair.access_token)} / ${short(pair.refresh_token)}`));
  res.json(pair);
});

app.get("/healthz", (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  log(`listening on http://localhost:${PORT}`);
  log(c.dim(`access tokens live ${ACCESS_TTL}s, refresh tokens rotate, reuse revokes the family`));
});
