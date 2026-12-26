import { withDatabase } from './database.ts';
import { loadSettings, readDatabaseId } from './settings.ts';
import { tell, tellFailure } from './tell.ts';

/**
 * Copies the production database into the private storage for backups, for the workflow "Backup" or by hand. Changes
 * nothing else.
 *
 *   node tools/release/back-up.ts
 */
try {
  loadSettings();
  const time = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const backup = await withDatabase(readDatabaseId(process.env), (production) =>
    production.backUp(`scheduled/${time}`),
  );
  tell(`Backup of the database: ${backup.path} (tables: ${backup.tables}, rows: ${backup.rows})`);
} catch (error) {
  tellFailure(error);
}
