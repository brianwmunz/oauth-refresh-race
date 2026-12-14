// Terminal output helpers so the demo reads well on screen.

import { OAuthError } from "./acme-client.js";

export const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

export function header(title: string) {
  console.log(`\n${c.bold(title)}\n`);
}

export function printResults(results: PromiseSettledResult<unknown>[], prefix = "request") {
  results.forEach((r, i) => {
    const n = String(i + 1).padStart(2, "0");
    if (r.status === "fulfilled") {
      console.log(`  ${prefix} ${n}  ${c.green("✓ 200 OK")}`);
    } else {
      const e = r.reason;
      const msg = e instanceof OAuthError ? e.message : String(e?.message ?? e);
      console.log(`  ${prefix} ${n}  ${c.red(`✗ ${msg}`)}`);
    }
  });
}

export function summary(results: PromiseSettledResult<unknown>[], refreshCalls: number) {
  const ok = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.length - ok;
  console.log("");
  console.log(
    `  ${c.bold(`${ok} succeeded`)}, ${failed ? c.red(`${failed} failed`) : "0 failed"}` +
      c.dim(`   (refresh calls: ${refreshCalls})`),
  );
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
