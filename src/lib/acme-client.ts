// Minimal client for the Acme mock provider.

export const ACME_URL = process.env.ACME_URL ?? "http://localhost:4000";
const CLIENT_ID = process.env.CLIENT_ID ?? "acme-demo";
const CLIENT_SECRET = process.env.CLIENT_SECRET ?? "acme-secret";

export type TokenResponse = {
  access_token: string;
  refresh_token?: string; // providers may leave this out when it hasn't changed
  expires_in: number;
};

export class OAuthError extends Error {
  constructor(public code: string, public description?: string) {
    super(description ? `${code} (${description})` : code);
  }
}

// Counts how many refresh calls this process made, so the demo can print it.
export const stats = { refreshCalls: 0 };

export async function refresh(refreshToken: string): Promise<TokenResponse> {
  stats.refreshCalls++;
  const res = await fetch(`${ACME_URL}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new OAuthError(body.error, body.error_description);
  return body;
}

export async function listWidgets(accessToken: string) {
  const res = await fetch(`${ACME_URL}/api/widgets`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new OAuthError("invalid_token", "access token rejected");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Demo helper: get a brand-new token pair, as if a user just connected.
export async function connect(): Promise<TokenResponse> {
  const res = await fetch(`${ACME_URL}/dev/connect`, { method: "POST" });
  if (!res.ok) throw new Error(`Is Acme running? (npm run acme) HTTP ${res.status}`);
  return res.json();
}
