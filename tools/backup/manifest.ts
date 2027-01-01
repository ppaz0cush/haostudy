import { z } from 'zod';
import { sha256Of } from '../checksum.ts';
import { Refusal } from '../command.ts';
import { MANIFEST_PATH, parseOrEmpty, readText, type Contents } from './contents.ts';

const manifestSchema = z.object({
  app: z.literal('haostudy'),
  /** Of the backup itself. The data has its own version. 1 was before there were Tech and Life. */
  format: z.literal(2),
  createdAt: z.string(),
  /** The commit of the app that made it. */
  commit: z.string(),
  source: z.string(),
  dataVersion: z.int(),
  /** Those that the database in `database.sql` has seen. */
  migrations: z.array(z.string()),
  /** Rows of each table in `database.sql`. */
  counts: z.record(z.string(), z.int()),
  notIncluded: z.record(z.string(), z.string()),
  /** Files that were lost already when the backup was made. */
  missingFiles: z.array(z.object({ sha256: z.string(), name: z.string() })),
  files: z.array(z.object({ path: z.string(), size: z.int(), sha256: z.string() })),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Null for what Settings has downloaded, which has none. */
export async function readManifest(contents: Contents): Promise<Manifest | null> {
  const text = await readText(contents, MANIFEST_PATH);
  if (text === null) return null;
  try {
    return manifestSchema.parse(JSON.parse(text));
  } catch (error) {
    const { app, format } = parseOrEmpty(text);
    if (app === 'haostudy' && typeof format === 'number' && format !== 2) {
      throw new Refusal(
        format > 2
          ? 'This backup was made by a newer version of HaoStudy. Use that version.'
          : 'This backup is from before Tech and Life, and cannot be opened any more. Its texts can still be read: unpack it and open index.html.',
      );
    }
    throw new Refusal(`${MANIFEST_PATH} is damaged: ${(error as Error).message}`);
  }
}

/** What is wrong with the files that the manifest names, and which others there are. */
export async function checkFiles(
  contents: Contents,
  { files }: Manifest,
): Promise<{ problems: string[]; unknown: string[] }> {
  const problems: string[] = [];
  for (const file of files) {
    const problem = await findDamage(contents, file);
    if (problem) problems.push(problem);
  }
  const known = new Set([MANIFEST_PATH, ...files.map(({ path }) => path)]);
  return { problems, unknown: [...contents.keys()].filter((path) => !known.has(path)) };
}

/** Null when a file is exactly what it was when the backup was made. */
export async function findDamage(
  contents: Contents,
  { path, size, sha256 }: Manifest['files'][number],
): Promise<string | null> {
  const read = contents.get(path);
  if (!read) return `${path} is missing`;
  try {
    const content = new Uint8Array(await (await read()).arrayBuffer());
    const isSame = content.byteLength === size && sha256Of(content) === sha256;
    return isSame ? null : `${path} is not what it was when the backup was made`;
  } catch (error) {
    return `${path} cannot be read: ${(error as Error).message}`;
  }
}
