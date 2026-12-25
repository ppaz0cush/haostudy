import type { StorageUse } from '@/contract';
import type { Env } from '../env';
import { DATABASE_LIMIT, MAX_TOTAL_BYTES } from '../limits';

/**
 * How much space is used. Every answer of the database says how large it is, so nothing has to be counted for that,
 * and the sizes of the files are known without asking the storage for each of them.
 */
export async function readStorageUse({ DB: db, ENVIRONMENT }: Env): Promise<StorageUse> {
  const { results, meta } = await db
    .prepare('SELECT count(*) AS number, coalesce(sum(size), 0) AS size FROM files')
    .all<{ number: number; size: number }>();
  const { number, size } = results[0]!;
  return {
    database: {
      used: meta.size_after,
      limit: ENVIRONMENT === 'production' ? DATABASE_LIMIT : null,
    },
    files: { used: size, limit: MAX_TOTAL_BYTES, count: number },
  };
}
