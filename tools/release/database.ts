import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createProduction, type Production } from './production.ts';
import { wranglerWith } from './wrangler.ts';

/** Works with one database at Cloudflare only. What this gets cannot publish anything by mistake. */
export async function withDatabase<T>(
  databaseId: string,
  work: (production: Production) => Promise<T>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'haostudy-'));
  try {
    const configuration = join(folder, 'wrangler.json');
    const database = {
      binding: 'DB',
      // Only for Wrangler. At Cloudflare, it can have another name.
      database_name: 'haostudy',
      database_id: databaseId,
      migrations_dir: resolve('server/migrations'),
    };
    writeFileSync(configuration, JSON.stringify({ name: 'haostudy', d1_databases: [database] }));
    return await work(createProduction(wranglerWith(configuration)));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
