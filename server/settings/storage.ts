import type { StorageUse } from '@/contract';

const MB = 1_000_000;

/** What the free plan of Cloudflare includes. Beyond it, the database refuses to store anything. */
const DATABASE_LIMIT = 500 * MB;
/** What is free of charge. R2 stores more than that and charges for it. */
const FILES_LIMIT = 10_000 * MB;

/**
 * How much space is used. Every answer of the database says how large it is, so nothing has to be counted for that,
 * and the sizes of the files are known without asking the storage for each of them.
 */
export async function readStorageUse(db: D1Database): Promise<StorageUse> {
  const { results, meta } = await db
    .prepare('SELECT count(*) AS number, coalesce(sum(size), 0) AS size FROM files')
    .all<{ number: number; size: number }>();
  const { number, size } = results[0]!;
  return {
    database: { used: meta.size_after, limit: DATABASE_LIMIT },
    files: { used: size, limit: FILES_LIMIT, count: number },
  };
}
