# Recording run sheet

Matches the demo script. Do the prep the day before so recording day is just running commands.

## Prep (before recording)

1. `npm install`, then `npm run db:up` (only needed if you show the workers demo).
2. Start Acme: `npm run acme`, then `ngrok http 4000` and note the tunnel URL.
3. Prismatic: scaffold, copy in `configPages.ts` and `flows.ts`, set `ACME_PUBLIC_URL`, build, import, deploy an instance, connect Acme. Copy the List Widgets webhook URL.
4. Do one full dry run of every command below.
5. Terminal: big font (18 to 20pt), dark theme, clear scrollback. Editor: same font size, hide the sidebar.

Keep the Acme terminal visible in a side pane for sections 1, 3 and 5. Its log is good B-roll.

## Section 1: cold open

```bash
clear && npm run -s naive
```

Expected: request 01 ✓, requests 02 to 20 ✗ `invalid_grant`, then "Connection is dead. User must re-authorize."

## Section 2: why it breaks

Editor on `src/naive.ts`, the `getToken()` function at the top.

## Section 3: the fix

Editor on `src/fixed.ts`. Highlight in order:
1. `withLock(\`refresh:${connectionId}\`, ...)`, the lock
2. `const current = await store.get(connectionId)`, the second read
3. `store.save(...)` with `fresh.refresh_token ?? current.refreshToken`, the one write

Then:

```bash
clear && npm run -s fixed
```

Expected: 20 ✓, "refresh calls: 1", "Connection is still healthy."

## Section 4: multi-worker note (code only)

Editor, side by side: the `withLock` import in `src/fixed.ts` and the `SELECT ... FOR UPDATE` in `src/fixed-postgres.ts`.

Optional B-roll if you want it: `npm run -s workers:memory` (breaks) and `npm run -s workers:postgres` (holds).

## Section 5: same thing on Prismatic

1. `prismatic/src/flows.ts` in the editor: no lock, no refresh logic, no token storage.
2. Fire the executions:

```bash
clear && npm run -s fire -- <webhook URL>
```

3. Prismatic: the instance's executions list (all green), then the connection's logs showing the refreshes.

With `ACCESS_TTL=120`, Prismatic refreshes every couple of minutes, so the refreshes show up in the Acme pane and the connection logs while you talk.

## Sections 6 and 7

On camera. Nothing to run.
