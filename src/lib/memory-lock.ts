// An in-memory, per-key lock (a promise chain per key).
// Works within ONE process. Every worker or container gets its own copy of this map,
// so across processes it doesn't lock anything. That's what fixed-postgres.ts is for.

const locks = new Map<string, Promise<unknown>>();

export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  const run = previous.catch(() => {}).then(fn);
  locks.set(key, run);
  try {
    return await run;
  } finally {
    if (locks.get(key) === run) locks.delete(key);
  }
}
