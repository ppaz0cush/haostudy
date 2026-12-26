import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProduction, type Production } from './production.ts';
import { wranglerWith } from './wrangler.ts';

/** Works with the production database only. What this gets cannot publish anything by mistake. */
export async function withDatabase<T>(
  databaseId: string,
  work: (production: Production) => Promise<T>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'haostudy-'));
  try {
    const configuration = join(folder, 'wrangler.json');
    const database = { binding: 'DB', database_name: 'haostudy', database_id: databaseId };
    writeFileSync(configuration, JSON.stringify({ name: 'haostudy', d1_databases: [database] }));
    return await work(createProduction(wranglerWith(configuration)));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
