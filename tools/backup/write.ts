import { createWriteStream, openAsBlob } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { currentSchemaVersion } from '@/contract';
import { createZip, type ZipEntry } from '@/data/zip';
import { readBuild } from '../build-information.ts';
import { sha256Of } from '../checksum.ts';
import { isCurrent, spaceOf } from '../../server/workspaces/workspaces.ts';
import { Refusal } from '../command.ts';
import { REPOSITORY } from '../data/folder.ts';
import { readMigrations } from '../data/migrations.ts';
import { nameFiles } from '../stored/owners.ts';
import { readRecords, readWorkspaces } from '../stored/records.ts';
import { temporaryFolder, type Source } from '../stored/source.ts';
import { countAll } from '../stored/tables.ts';
import type { NotCopiedTable } from '../../server/maintenance/tables.ts';
import { DUMP_PATH, MANIFEST_PATH } from './contents.ts';
import { writeCurrentContent } from './current-content.ts';
import { writeDump } from './dump.ts';
import { fetchFiles } from './files.ts';
import type { Manifest } from './manifest.ts';
import { INDEX, README } from './readme.ts';

/** Most belong to one installation. Whoever finds a backup must not be able to sign in with it. */
const NOT_INCLUDED: Record<NotCopiedTable, string> = {
  credentials: 'The password. An installation that is restored keeps its own or asks for a new one',
  sessions: 'Browsers that are signed in, keys for programs, and AIs that are connected',
  ai_tokens: 'What AIs that are connected sign in with',
  known_browsers: 'Browsers in which somebody has signed in before',
  failed_sign_ins: 'Attempts to sign in',
  uploads: 'Files that were on their way at that moment',
  public_links:
    'What everybody can open. Everything is private in an installation that is restored',
  render_passes: 'With what browsers open private pages of Render',
  remembered_answers: 'What programs were told about their changes, which is kept for a day',
  search_texts: 'What the search has prepared, which it makes again',
  search_progress: 'How far it has come with that',
  uses: 'Where concepts are used, which the app finds out again',
  uses_progress: 'How far it has come with that',
};

/**
 * Writes everything that a source has into one archive. For each workspace, it contains what Settings downloads there, so that the
 * app can restore it, too.
 */
export async function writeArchive(source: Source, target: string): Promise<Manifest> {
  requirePresentVersion(source);
  const temporary = temporaryFolder();
  try {
    const files = await fetchFiles(source, temporary.path);
    const createdAt = new Date().toISOString();
    const present = readWorkspaces(source.db)
      .filter(isCurrent)
      .map((workspace) => ({
        space: spaceOf(workspace),
        records: readRecords(source.db, workspace.id),
      }));
    const used = new Set(
      present.flatMap(({ records }) => records.attachments.map(({ sha256 }) => sha256)),
    );
    const dump = join(temporary.path, DUMP_PATH);
    writeDump(source.db, dump);
    const entries: ZipEntry[] = [
      { path: 'README.txt', content: new Blob([README]) },
      { path: 'index.html', content: new Blob([INDEX]) },
      ...present.flatMap(({ space, records }) =>
        writeCurrentContent(source.db, space, records, files.found),
      ),
      { path: DUMP_PATH, content: await openAsBlob(dump), compress: true },
      ...[...files.found]
        .filter(([sha256]) => !used.has(sha256))
        .map(([sha256, content]) => ({ path: `other-files/${sha256}`, content })),
    ];
    const manifest: Manifest = {
      app: 'haostudy',
      format: 2,
      createdAt,
      commit: readBuild(REPOSITORY).commit,
      source: source.description,
      dataVersion: currentSchemaVersion(),
      migrations: readMigrations(source.db).applied.map(({ name }) => name),
      counts: countAll(source.db),
      notIncluded: NOT_INCLUDED,
      missingFiles: nameAll(files.missing, source),
      files: await describeFiles(entries),
    };
    const { file, skipped } = await createZip([
      { path: MANIFEST_PATH, content: new Blob([JSON.stringify(manifest, null, 2)]) },
      ...entries,
    ]);
    if (skipped.length > 0) throw new Error(`Could not be read again: ${skipped.join(', ')}`);
    await pipeline(
      Readable.fromWeb(file.stream() as ReadableStream),
      createWriteStream(target, { mode: 0o600 }),
    );
    return manifest;
  } finally {
    temporary.remove();
  }
}

/** The records are read as this version of the code knows them. */
function requirePresentVersion({ db, description }: Source): void {
  const { waiting, unknown } = readMigrations(db);
  if (unknown.length > 0) {
    throw new Refusal(
      `The data in ${description} was written by a newer version of HaoStudy (${unknown.join(', ')}). Use that version to back it up.`,
    );
  }
  if (waiting.length > 0) {
    throw new Refusal(
      `The data in ${description} was written by an earlier version of HaoStudy. Start the app once, which updates it after making a copy, or use the version that wrote it.`,
    );
  }
}

function nameAll(checksums: readonly string[], source: Source): Manifest['missingFiles'] {
  const names = nameFiles(source);
  return checksums.map((sha256) => ({ sha256, name: names.get(sha256) ?? 'used by no record' }));
}

async function describeFiles(entries: readonly ZipEntry[]): Promise<Manifest['files']> {
  const files: Manifest['files'] = [];
  // One after the other, because all of them may not fit into memory.
  for (const { path, content } of entries) {
    const sha256 = sha256Of(new Uint8Array(await content.arrayBuffer()));
    files.push({ path, size: content.size, sha256 });
  }
  return files;
}
