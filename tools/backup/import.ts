import { readArchive } from '@/data/backup';
import { fitSnapshot } from '@/data/fit-snapshot';
import { createServerGateway } from '@/data/server/gateway';
import type { Space } from '@/domain';
import { Refusal } from '../command.ts';
import type { DataFolder } from '../data/folder.ts';
import { applyMigrations } from '../data/migrations.ts';
import { openRuntime } from '../data/runtime.ts';
import { withServer } from '../data/server.ts';
import { spacesIn, type Contents } from './contents.ts';

export interface Imported {
  spaces: readonly Space[];
  /** Names of files that the backup should have. */
  missingFiles: string[];
  /** What had to be changed so that the data follows the rules of the database, in words for the user. */
  repairs: string[];
}

/** Brings the present data of a backup (each `data.json`) into an empty folder, in the same way as Settings does. */
export async function importPresent(contents: Contents, { state }: DataFolder): Promise<Imported> {
  const spaces = await spacesIn(contents);
  const result = { spaces, missingFiles: [] as string[], repairs: [] as string[] };
  const backups = await Promise.all(
    spaces.map(async (space) => ({ space, ...(await readArchive(contents, space)) })),
  ).catch((error: Error) => {
    throw new Refusal(error.message);
  });
  await applyMigrations(state);
  const runtime = await openRuntime(state);
  try {
    for (const { space, missingFiles, settings, source, ...backup } of backups) {
      const { snapshot, repairs } = fitSnapshot(backup, space);
      result.missingFiles.push(...missingFiles);
      result.repairs.push(...repairs);
      await withServer(
        runtime,
        async (connection) => {
          const gateway = createServerGateway(connection);
          await gateway.replaceAll(snapshot, { source });
          await gateway.saveSettings(settings);
        },
        space,
      );
    }
  } finally {
    await runtime.close();
  }
  return result;
}
