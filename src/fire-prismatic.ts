// Fire 20 executions of the Prismatic "List Widgets" flow at once.
//   npm run fire -- https://hooks.prismatic.io/trigger/XXXX
// Each call runs synchronously so you can see the result per request.

import { header, printResults, summary } from "./lib/output.js";

const url = process.argv[2];
if (!url) {
  console.error("Usage: npm run fire -- <flow webhook URL>");
  process.exit(1);
}

async function invoke() {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "prismatic-synchronous": "true" },
    body: "{}",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`);
  return res.text();
}

async function main() {
  header("20 executions on Prismatic, same connection");
  const results = await Promise.allSettled(Array.from({ length: 20 }, invoke));
  printResults(results, "execution");
  summary(results, 0);
  console.log("");
}

main();
