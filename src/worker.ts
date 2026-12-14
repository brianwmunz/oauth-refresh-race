// One worker process. workers.ts starts several of these at once.
// LOCK=memory  -> the fixed.ts approach (in-memory lock), with the shared Postgres token store
// LOCK=postgres -> fixed-postgres.ts (row lock in Postgres)

import * as acme from "./lib/acme-client.js";
import * as db from "./lib/pg-store.js";
import { withLock } from "./lib/memory-lock.js";
import { getToken as getTokenPostgres } from "./fixed-postgres.js";
import { sleep } from "./lib/output.js";

const mode = process.env.LOCK ?? "memory";
const connectionId = process.env.CONNECTION_ID ?? "customer-a";
const requests = Number(process.env.REQUESTS ?? 5);
const startAt = Number(process.env.START_AT ?? Date.now());

const REFRESH_BUFFER_MS = 30_000;
const needsRefresh = (expiresAt: Date) => Date.now() >= expiresAt.getTime() - REFRESH_BUFFER_MS;

const pool = db.createPool();

// fixed.ts logic, pointed at the shared table. The lock only covers THIS process.
async function getTokenMemoryLock(connectionId: string): Promise<string> {
  const cred = await db.get(pool, connectionId);
  if (!needsRefresh(cred.expires_at)) return cred.access_token;
  return withLock(`refresh:${connectionId}`, async () => {
    const current = await db.get(pool, connectionId);
    if (!needsRefresh(current.expires_at)) return current.access_token;
    const fresh = await acme.refresh(current.refresh_token);
    await db.save(
      pool,
      connectionId,
      fresh.access_token,
      fresh.refresh_token ?? current.refresh_token,
      new Date(Date.now() + fresh.expires_in * 1000),
    );
    return fresh.access_token;
  });
}

async function handleRequest() {
  const token =
    mode === "postgres"
      ? await getTokenPostgres(pool, connectionId)
      : await getTokenMemoryLock(connectionId);
  return acme.listWidgets(token);
}

async function main() {
  // Everyone starts at the same moment, like a burst of traffic.
  await sleep(Math.max(0, startAt - Date.now()));
  const results = await Promise.allSettled(Array.from({ length: requests }, handleRequest));
  process.send?.({
    results: results.map((r) =>
      r.status === "fulfilled" ? { ok: true } : { ok: false, error: String(r.reason?.message ?? r.reason) },
    ),
    refreshCalls: acme.stats.refreshCalls,
  });
  await pool.end();
}

main();
