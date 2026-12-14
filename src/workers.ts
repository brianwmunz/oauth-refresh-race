// Runs 4 worker processes x 5 requests against one connection, all at once.
//   npm run workers:memory    -> in-memory lock (fixed.ts) across processes: breaks again
//   npm run workers:postgres  -> Postgres row lock (fixed-postgres.ts): holds

import { fork } from "node:child_process";
import * as acme from "./lib/acme-client.js";
import * as db from "./lib/pg-store.js";
import { c, header } from "./lib/output.js";

const mode = process.argv[2] === "postgres" ? "postgres" : "memory";
const WORKERS = 4;
const REQUESTS_PER_WORKER = 5;
const connectionId = "customer-a";

type WorkerResult = { results: { ok: boolean; error?: string }[]; refreshCalls: number };

async function main() {
  const pool = db.createPool();
  await db.setup(pool);
  const pair = await acme.connect();
  await db.seed(pool, connectionId, pair.access_token, pair.refresh_token!, new Date(Date.now() - 1000));

  header(
    `${WORKERS} workers x ${REQUESTS_PER_WORKER} requests, ` +
      (mode === "postgres" ? "Postgres row lock" : "in-memory lock in each worker"),
  );

  const startAt = Date.now() + 1500; // give every process time to boot
  const runs = Array.from({ length: WORKERS }, (_, i) =>
    new Promise<WorkerResult>((resolve, reject) => {
      const child = fork(new URL("./worker.ts", import.meta.url).pathname, {
        execArgv: ["--import", "tsx"],
        env: {
          ...process.env,
          LOCK: mode,
          CONNECTION_ID: connectionId,
          REQUESTS: String(REQUESTS_PER_WORKER),
          START_AT: String(startAt),
          WORKER: String(i + 1),
        },
      });
      child.on("message", (m) => resolve(m as WorkerResult));
      child.on("error", reject);
    }),
  );

  const all = await Promise.all(runs);
  let ok = 0;
  let failed = 0;
  let refreshes = 0;
  all.forEach((w, i) => {
    const marks = w.results.map((r) => (r.ok ? c.green("✓") : c.red("✗"))).join(" ");
    console.log(`  worker ${i + 1}  ${marks}`);
    ok += w.results.filter((r) => r.ok).length;
    failed += w.results.filter((r) => !r.ok).length;
    refreshes += w.refreshCalls;
  });
  const firstError = all.flatMap((w) => w.results).find((r) => !r.ok)?.error;

  console.log("");
  console.log(
    `  ${c.bold(`${ok} succeeded`)}, ${failed ? c.red(`${failed} failed`) : "0 failed"}` +
      c.dim(`   (refresh calls: ${refreshes})`),
  );
  if (firstError) console.log(c.dim(`  first error: ${firstError}`));

  const cred = await db.get(pool, connectionId);
  try {
    await acme.refresh(cred.refresh_token);
    console.log(`\n  ${c.green(c.bold("Connection is still healthy."))}\n`);
  } catch {
    console.log(`\n  ${c.red(c.bold("Connection is dead. User must re-authorize."))}\n`);
  }
  await pool.end();
}

main();
