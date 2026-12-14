// The "if expired, refresh" code most of us write first.
// Works great with one request at a time. Run it with 20 at once and watch what happens.

import * as acme from "./lib/acme-client.js";
import { store } from "./lib/memory-store.js";

async function getToken(connectionId: string): Promise<string> {
  const cred = await store.get(connectionId);

  if (Date.now() >= cred.expiresAt) {
    const fresh = await acme.refresh(cred.refreshToken);
    await store.save(connectionId, {
      accessToken: fresh.access_token,
      refreshToken: fresh.refresh_token!,
      expiresAt: Date.now() + fresh.expires_in * 1000,
    });
    return fresh.access_token;
  }

  return cred.accessToken;
}

async function handleRequest(connectionId: string) {
  const token = await getToken(connectionId);
  return acme.listWidgets(token);
}

// ---------------------------------------------------------------------------
// Demo runner: one customer's connection, token just expired, 20 requests land at once.

import { c, header, printResults, summary } from "./lib/output.js";

async function main() {
  const connectionId = "customer-a";
  const pair = await acme.connect();
  await store.save(connectionId, {
    accessToken: pair.access_token,
    refreshToken: pair.refresh_token!,
    expiresAt: Date.now() - 1000, // the token expired a second ago
  });

  header("20 requests, one connection, token just expired");
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => handleRequest(connectionId)),
  );
  printResults(results);
  summary(results, acme.stats.refreshCalls);

  // Is the connection still usable? Try the refresh token we have on file.
  const cred = await store.get(connectionId);
  try {
    await acme.refresh(cred.refreshToken);
    console.log(`\n  ${c.green("Connection is still healthy.")}\n`);
  } catch {
    console.log(`\n  ${c.red(c.bold("Connection is dead. User must re-authorize."))}\n`);
  }
}

main();
