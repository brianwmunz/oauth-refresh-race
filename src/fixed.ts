// The fix, in one process:
//   1. A lock scoped to this one connection.
//   2. Once you have the lock, read the token again.
//   3. Save everything in one write, and keep the old refresh token if the provider didn't send a new one.

import * as acme from "./lib/acme-client.js";
import { store } from "./lib/memory-store.js";
// In-memory lock: fine for one process, not across workers. See fixed-postgres.ts.
import { withLock } from "./lib/memory-lock.js";

// Refresh a little early. Good hygiene, but NOT what fixes the race. The lock does that.
const REFRESH_BUFFER_MS = 30_000;
const needsRefresh = (expiresAt: number) => Date.now() >= expiresAt - REFRESH_BUFFER_MS;

async function getToken(connectionId: string): Promise<string> {
  const cred = await store.get(connectionId);
  if (!needsRefresh(cred.expiresAt)) return cred.accessToken;

  // 1. One refresh at a time, per connection (not one big lock for everyone).
  return withLock(`refresh:${connectionId}`, async () => {
    // 2. Read again. Someone else may have refreshed while we waited.
    const current = await store.get(connectionId);
    if (!needsRefresh(current.expiresAt)) return current.accessToken;

    const fresh = await acme.refresh(current.refreshToken);

    // 3. One write with everything. Keep the old refresh token if none came back.
    await store.save(connectionId, {
      accessToken: fresh.access_token,
      refreshToken: fresh.refresh_token ?? current.refreshToken,
      expiresAt: Date.now() + fresh.expires_in * 1000,
    });
    return fresh.access_token;
  });
}

async function handleRequest(connectionId: string) {
  const token = await getToken(connectionId);
  return acme.listWidgets(token);
}

// ---------------------------------------------------------------------------
// Demo runner: same setup as naive.ts.

import { c, header, printResults, summary } from "./lib/output.js";

async function main() {
  const connectionId = "customer-a";
  const pair = await acme.connect();
  await store.save(connectionId, {
    accessToken: pair.access_token,
    refreshToken: pair.refresh_token!,
    expiresAt: Date.now() - 1000,
  });

  header("Same 20 requests, with the fix");
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => handleRequest(connectionId)),
  );
  printResults(results);
  summary(results, acme.stats.refreshCalls);

  const cred = await store.get(connectionId);
  try {
    await acme.refresh(cred.refreshToken);
    console.log(`\n  ${c.green(c.bold("Connection is still healthy."))}\n`);
  } catch {
    console.log(`\n  ${c.red(c.bold("Connection is dead. User must re-authorize."))}\n`);
  }
}

main();
