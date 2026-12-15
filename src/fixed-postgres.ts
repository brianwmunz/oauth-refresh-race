// Same three steps as fixed.ts, but with a lock every worker can see:
// a row lock on the credential itself (SELECT ... FOR UPDATE).
//
//   1. Lock this one connection's row.
//   2. The locked read IS the second read: you get the latest token, after anyone else's refresh.
//   3. Save everything in one UPDATE, inside the same transaction.
//
// If a worker crashes mid-refresh, its transaction ends and Postgres releases the lock.
// Tradeoff: the transaction (and a pool connection) stays open during the provider call.

import type pg from "pg";
import * as acme from "./lib/acme-client.js";
import * as db from "./lib/pg-store.js";

const REFRESH_BUFFER_MS = 30_000;
const needsRefresh = (expiresAt: Date) => Date.now() >= expiresAt.getTime() - REFRESH_BUFFER_MS;

export async function getToken(pool: pg.Pool, connectionId: string): Promise<string> {
  const cred = await db.get(pool, connectionId);
  if (!needsRefresh(cred.expires_at)) return cred.access_token;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 1 + 2. Lock this connection's row and read the latest version of it.
    const { rows } = await client.query<db.CredentialRow>(
      `SELECT * FROM credentials
        WHERE connection_id = $1
        FOR UPDATE`,
      [connectionId],
    );
    const current = rows[0];
    if (!needsRefresh(current.expires_at)) {
      await client.query("COMMIT");
      return current.access_token;
    }

    const fresh = await acme.refresh(current.refresh_token);

    // 3. One write with everything. Keep the old refresh token if none came back.
    await client.query(
      `UPDATE credentials
          SET access_token = $2, refresh_token = $3, expires_at = $4, version = version + 1
        WHERE connection_id = $1`,
      [
        connectionId,
        fresh.access_token,
        fresh.refresh_token ?? current.refresh_token,
        new Date(Date.now() + fresh.expires_in * 1000),
      ],
    );
    await client.query("COMMIT");
    return fresh.access_token;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
