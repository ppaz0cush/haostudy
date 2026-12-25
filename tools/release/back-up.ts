import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProduction } from './production.ts';
import { readDatabaseId } from './settings.ts';
import { tell, tellFailure } from './tell.ts';
import { wranglerWith } from './wrangler.ts';

/**
 * Copies the production database into the private storage for backups, for the workflow "Backup". Changes nothing else.
 *
 *   node tools/release/back-up.ts
 */
const folder = mkdtempSync(join(tmpdir(), 'haostudy-'));
try {
  const databaseId = readDatabaseId(process.env);
  // Only the database: this must not be able to publish anything by mistake.
  const configuration = join(folder, 'wrangler.json');
  const database = { binding: 'DB', database_name: 'haostudy', database_id: databaseId };
  writeFileSync(configuration, JSON.stringify({ name: 'haostudy', d1_databases: [database] }));

  const time = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const backup = await createProduction(wranglerWith(configuration)).backUp(`scheduled/${time}`);
  tell(`Backup of the database: ${backup.path} (tables: ${backup.tables}, rows: ${backup.rows})`);
} catch (error) {
  tellFailure(error);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
