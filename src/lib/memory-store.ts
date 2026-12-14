// A stand-in for your credential table, kept in memory for the single-process demos.
// Reads and writes are async on purpose, like a real database call.

export type Credential = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
};

const rows = new Map<string, Credential>();
const tick = () => new Promise((r) => setTimeout(r, 5));

export const store = {
  async get(connectionId: string): Promise<Credential> {
    await tick();
    const row = rows.get(connectionId);
    if (!row) throw new Error(`No credential for ${connectionId}`);
    return { ...row };
  },
  async save(connectionId: string, cred: Credential): Promise<void> {
    await tick();
    rows.set(connectionId, { ...cred });
  },
};
