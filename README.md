# What happens when 20 requests refresh the same OAuth token

A small, runnable demo of the OAuth refresh-token race, and how to fix it.

> **This is an example repo.** It's companion code for a video walkthrough of the concepts below: why the race happens, the three-step fix, and what changes when a platform handles the refresh for you. It's built to be read, run and poked at, not dropped into production as-is.

When a provider rotates refresh tokens (every refresh returns a new one and the old one stops working), the usual "if expired, refresh" code works fine one request at a time. Send 20 requests at the same customer's connection right as the token expires, and they all try to refresh with the same refresh token. One wins, the rest fail with `invalid_grant`, and if the provider treats reuse as theft, the whole connection dies.

This repo lets you watch that happen, then fix it.

## What's in here

| File | What it shows |
| --- | --- |
| `src/acme/server.ts` | **Acme**, a mock OAuth provider with rotating refresh tokens and reuse detection |
| `src/naive.ts` | The "if expired, refresh" version. 20 requests, 1 succeeds, connection dies |
| `src/fixed.ts` | The fix in one process: a per-connection lock, a second read, one atomic save |
| `src/fixed-postgres.ts` | The same fix with a lock every worker can see (a Postgres row lock) |
| `src/workers.ts` | 4 processes x 5 requests, to show the in-memory lock breaking and the Postgres lock holding |
| `prismatic/` | A Prismatic code-native integration that uses the same Acme provider |

## Run it

You'll need Node 20+ and, for the multi-worker demo, Docker (or any Postgres).

```bash
npm install
npm run acme          # terminal 1: start the mock provider on :4000
npm run naive         # terminal 2: 20 requests, watch it break
npm run fixed         # same 20 requests, with the fix
```

Multiple workers:

```bash
npm run db:up               # Postgres in Docker
npm run workers:memory      # in-memory lock in each worker: breaks again
npm run workers:postgres    # Postgres row lock: holds
```

Point at a different Postgres with `DATABASE_URL`.

## The fix in three steps

1. **Lock per connection.** Only one refresh at a time for a given connection. Not one global lock, because customer A's refresh shouldn't block customer B.
2. **Read again once you have the lock.** If another request refreshed while you were waiting, use its token and skip your refresh. This is the step people miss.
3. **Save it all in one write.** Access token, refresh token and expiry together. If the provider doesn't send a new refresh token, keep the one you had.

Refreshing a little early (a buffer before expiry) is good hygiene, but it doesn't fix the race on its own. Twenty requests can hit the refresh window at the same moment just as easily as they hit the expiry.

### In-memory vs shared locks

`fixed.ts` uses an in-memory lock, which only works inside one process. With multiple workers or containers, each has its own copy, so you need a shared lock.

`fixed-postgres.ts` uses `SELECT ... FOR UPDATE` on the credential row. The locked read doubles as the second read, the update happens in the same transaction, and if a worker crashes, Postgres releases the lock when the transaction ends. The tradeoff: the transaction holds a pool connection open during the call to the provider, which matters under heavy load or with tight connection limits.

Using Redis instead? That works too. Just remember a Redis lock is a lease: it expires. If a refresh runs longer than the lease, a second worker can grab the lock, so release only if you still own it, and guard the save with a version check.

## Acme settings

| Env var | Default | What it does |
| --- | --- | --- |
| `PORT` | `4000` | Port |
| `ACCESS_TTL` | `120` | Access token lifetime in seconds |
| `REFRESH_LATENCY_MS` | `250` | Simulated network time for a refresh (the race window) |
| `CLIENT_ID` / `CLIENT_SECRET` | `acme-demo` / `acme-secret` | Client credentials |

Acme is a demo. No persistence, no real security.

## The Prismatic version

The `prismatic/` folder has the two files you need for a code-native integration with an OAuth 2.0 connection to Acme, and a flow that lists widgets. The flow has no lock, no refresh logic and no token storage. Prismatic refreshes the connection's token outside of your executions, before it expires.

1. Expose Acme publicly so Prismatic can reach the token URL and API, for example `ngrok http 4000`.
2. Scaffold an integration: `prism integrations:init acme-oauth-demo`, then `cd acme-oauth-demo && npm install`.
3. Copy `prismatic/src/configPages.ts` and `prismatic/src/flows.ts` over the scaffold's files, and set `ACME_PUBLIC_URL` in `configPages.ts` to your tunnel URL.
4. `npm run build`, then `prism integrations:import --open`.
5. Deploy an instance, connect Acme (click **Allow**), and copy the List Widgets webhook URL.
6. Back in this repo: `npm run fire -- <webhook URL>` sends 20 executions at once.

Watch the Acme terminal: you'll see Prismatic's scheduled refreshes, one per connection, and none from your executions.

One caveat: a run that's already going keeps the token it started with. That's fine for most APIs, because a new token doesn't revoke the old one. A few providers do revoke the old access token when a new one is issued, so a long run can hit a 401 partway through.

## License

MIT
