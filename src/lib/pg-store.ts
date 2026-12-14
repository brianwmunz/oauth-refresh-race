// The credential table in Postgres, shared by every worker.

import pg from "pg";

export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/oauth_demo";

export function createPool() {
  return new pg.Pool({ connectionString: DATABASE_URL, max: 10 });
}

export type CredentialRow = {
  connection_id: string;
  access_token: string;
  refresh_token: string;
  expires_at: Date;
  version: number;
};

export async function setup(pool: pg.Pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS credentials (
      connection_id text PRIMARY KEY,
      access_token  text NOT NULL,
      refresh_token text NOT NULL,
      expires_at    timestamptz NOT NULL,
      version       integer NOT NULL DEFAULT 1
    )`);
}

export async function seed(
  pool: pg.Pool,
  connectionId: string,
  accessToken: string,
  refreshToken: string,
  expiresAt: Date,
) {
  await pool.query(
    `INSERT INTO credentials (connection_id, access_token, refresh_token, expires_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (connection_id) DO UPDATE
       SET access_token = $2, refresh_token = $3, expires_at = $4, version = credentials.version + 1`,
    [connectionId, accessToken, refreshToken, expiresAt],
  );
}

export async function get(pool: pg.Pool, connectionId: string): Promise<CredentialRow> {
  const { rows } = await pool.query(`SELECT * FROM credentials WHERE connection_id = $1`, [
    connectionId,
  ]);
  if (!rows[0]) throw new Error(`No credential for ${connectionId}`);
  return rows[0];
}

export async function save(
  pool: pg.Pool,
  connectionId: string,
  accessToken: string,
  refreshToken: string,
  expiresAt: Date,
) {
  await pool.query(
    `UPDATE credentials
        SET access_token = $2, refresh_token = $3, expires_at = $4, version = version + 1
      WHERE connection_id = $1`,
    [connectionId, accessToken, refreshToken, expiresAt],
  );
}
