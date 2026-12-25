import { gunzipSync } from 'node:zlib';
import {
  documentSchema,
  drawingSchema,
  type RefusedRecord,
  type TableName,
  type WireRecord,
} from '@/contract';
import { idsIn } from '@/data/ids-in';
import type { Drawing, Id, RichDocument } from '@/domain';
import { unknownContent } from '@/features/documents/unknown-content';
import { ApiError } from '../../server/http/errors.ts';
import { requireValid } from '../../server/records/validate.ts';
import { sha256Of } from '../checksum.ts';
import { count, formatSize } from '../text.ts';
import { nameOwners } from './owners.ts';
import { readRecords, readStored, readWorkspaces, type WireTables } from './records.ts';
import { drawingsInBlocks, filesInBlocks, filesInDrawing } from './references.ts';
import type { Source } from './source.ts';

export interface Finding {
  check: string;
  /** Something is damaged or lost. Everything else is only worth knowing. */
  isProblem: boolean;
  title: string;
  items: string[];
}

/** Looks at everything that is stored and changes nothing. */
export async function checkIntegrity(source: Source): Promise<Finding[]> {
  const findings = checkDatabase(source);
  // A damaged database cannot be read any further.
  if (findings.some(({ check }) => check === 'database')) return findings;
  const { files, sizes } = await checkFiles(source);
  findings.push(...files, checkVersions(source));
  for (const { id, status } of readWorkspaces(source.db)) {
    // What an import has not finished is neither complete nor in use.
    if (status === 'importing') continue;
    const where = status === 'kept' ? ` in the data that was put aside (${id})` : '';
    const records = readRecords(source.db, id);
    for (const finding of checkRecords(records, sizes)) {
      findings.push({ ...finding, title: `${finding.title}${where}` });
    }
  }
  return findings.filter(({ items }) => items.length > 0);
}

function checkDatabase({ db }: Source): Finding[] {
  const damage = db
    .prepare('PRAGMA integrity_check')
    .all()
    .map((row) => String(row.integrity_check));
  if (damage[0] !== 'ok') {
    return [problem('database', 'SQLite finds damage in the database', damage)];
  }
  const broken = db.prepare('PRAGMA foreign_key_check').all() as {
    table: string;
    rowid: number | null;
    parent: string;
  }[];
  return broken.length === 0
    ? []
    : [
        problem(
          'foreign-keys',
          'Rows refer to something that is not there',
          broken.map(
            ({ table, rowid, parent }) =>
              `${table}${rowid === null ? '' : ` row ${rowid}`} refers to a missing row in ${parent}`,
          ),
        ),
      ];
}

const problem = (check: string, title: string, items: string[]): Finding => ({
  check,
  isProblem: true,
  title,
  items,
});
const note = (check: string, title: string, items: string[]): Finding => ({
  ...problem(check, title, items),
  isProblem: false,
});

/** Whether the content of every file is there and still the same. */
async function checkFiles(
  source: Source,
): Promise<{ files: Finding[]; sizes: Map<string, number> }> {
  const known = source.db.prepare('SELECT sha256, size FROM files ORDER BY sha256').all() as {
    sha256: string;
    size: number;
  }[];
  const missing: string[] = [];
  const damaged: string[] = [];
  const names = nameFiles(source);
  for (const { sha256, size } of known) {
    const label = `${sha256.slice(0, 12)}… ${names.get(sha256) ?? '(used by no record)'}`;
    const content = await source.readFile(sha256);
    if (!content) missing.push(label);
    else if (content.byteLength !== size || sha256Of(content) !== sha256) damaged.push(label);
  }
  const sizes = new Map(known.map(({ sha256, size }) => [sha256, size]));
  const unknown = ((await source.listFiles()) ?? []).filter(({ sha256 }) => !sizes.has(sha256));
  return {
    sizes,
    files: [
      problem('missing-files', 'The content of files is missing', missing),
      problem('damaged-files', 'The content of files is not what it was', damaged),
      note(
        'unknown-files',
        'Content is stored that the database does not know',
        unknown.map(({ sha256, size }) => `${sha256.slice(0, 12)}… ${formatSize(size)}`),
      ),
    ],
  };
}

/** Whether every earlier version of a document or drawing can still be brought back. */
function checkVersions({ db }: Source): Finding {
  const rows = db
    .prepare(
      `SELECT table_name || ' ' || record_id || ', version ' || revision AS name, record, size
       FROM content_versions`,
    )
    .all() as { name: string; record: Uint8Array | string; size: number }[];
  const isReadable = (record: Uint8Array | string, size: number) => {
    try {
      // Long ones are copied by the database, which counts an emoji as one character. JavaScript counts two.
      const [text, length] =
        typeof record === 'string'
          ? [record, Array.from(record).length]
          : ((unpacked) => [unpacked, unpacked.length] as const)(gunzipSync(record).toString());
      return length === size && JSON.parse(text) !== null;
    } catch {
      return false;
    }
  };
  return problem(
    'damaged-versions',
    'Earlier versions cannot be read',
    rows.filter(({ record, size }) => !isReadable(record, size)).map(({ name }) => name),
  );
}

const nameFiles = ({ db }: Source): Map<string, string> =>
  new Map(
    db
      .prepare('SELECT sha256, name FROM attachments')
      .all()
      .map(({ sha256, name }) => [String(sha256), String(name)]),
  );

function checkRecords(records: WireTables, sizes: ReadonlyMap<string, number>): Finding[] {
  const documents = readStored(records, 'documents');
  const drawings = readStored(records, 'drawings');
  // Whatever looks into the content expects the right form.
  const validDocuments = documents.filter((it) => documentSchema.safeParse(it).success);
  const validDrawings = drawings.filter((it) => drawingSchema.safeParse(it).success);
  const owners = nameOwners(records);
  const nameOf = (id: Id) => `${id} (${owners.get(id) ?? 'nothing refers to it'})`;
  return [
    problem('refused-records', 'Records do not have the form that the app expects', [
      ...refusedByServer(records),
      ...refusedByApp(documents, drawings),
    ]),
    problem(
      'file-sizes',
      'Records and files disagree about the size',
      records.attachments
        .filter((it) => 'sha256' in it && sizes.get(it.sha256) !== it.size)
        .map(({ id }) => id),
    ),
    checkReferences(records, validDocuments, validDrawings, nameOf),
    ...findUnused(records, documents, drawings, owners),
    note(
      'not-editable',
      'Documents are only shown, because they contain something that this version cannot edit',
      validDocuments.flatMap(({ id, blocks }) => {
        const unknown = unknownContent(blocks);
        return unknown.length === 0 ? [] : [`${nameOf(id)}: ${unknown.join(', ')}`];
      }),
    ),
    note(
      'conflicts',
      'Drawings have another version that waits for a decision',
      validDrawings
        .filter(({ conflicts }) => conflicts.length > 0)
        .map(({ id, conflicts }) => `${id}: ${count(conflicts.length, 'other version')}`),
    ),
  ];
}

/** What the server would not store today. */
const refusedByServer = (records: WireTables): string[] =>
  Object.entries(records).flatMap(([table, list]) => {
    const changes = list.map((value: WireRecord) => ({
      table: table as TableName,
      id: value.id,
      value,
    }));
    try {
      // Every record is measured, not only those of large requests.
      requireValid(changes, Infinity);
      return [];
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const { refused } = error.details as { refused: RefusedRecord[] };
      return refused.map(({ id, reason }) => `${table} ${id}: ${reason}`);
    }
  });

/** The server does not look into content, but a backup with such a document could not be restored. */
const refusedByApp = (documents: RichDocument[], drawings: Drawing[]): string[] =>
  (
    [
      ['documents', documentSchema, documents],
      ['drawings', drawingSchema, drawings],
    ] as const
  ).flatMap(([table, schema, list]) =>
    list.flatMap((record) => {
      const issue = schema.safeParse(record).error?.issues[0];
      return issue ? [`${table} ${record.id}: ${issue.path.join('.')}: ${issue.message}`] : [];
    }),
  );

function checkReferences(
  records: WireTables,
  documents: RichDocument[],
  drawings: Drawing[],
  nameOf: (id: Id) => string,
): Finding {
  const isFile = new Set(records.attachments.map(({ id }) => id));
  const isDrawing = new Set(records.drawings.map(({ id }) => id));
  const lost = (ids: Id[], known: Set<Id>, where: string, what: string) =>
    ids.filter((id) => !known.has(id)).map((id) => `${where} mentions the ${what} ${id}`);
  return problem('broken-references', 'Something that is shown does not exist', [
    ...documents.flatMap(({ id, blocks }) => [
      ...lost(filesInBlocks(blocks), isFile, nameOf(id), 'file'),
      ...lost(drawingsInBlocks(blocks), isDrawing, nameOf(id), 'drawing'),
    ]),
    ...drawings.flatMap((drawing) =>
      lost(filesInDrawing(drawing), isFile, `drawing ${drawing.id}`, 'file'),
    ),
  ]);
}

/**
 * The app keeps these when a concept or question is deleted, so that this can be undone. Settings can delete them. Like
 * there, everything that looks like an id counts as use.
 */
function findUnused(
  records: WireTables,
  documents: RichDocument[],
  drawings: Drawing[],
  owners: ReadonlyMap<Id, string>,
): Finding[] {
  const owned = documents.filter(({ id }) => owners.has(id));
  const shown = idsIn(['drawing', 'file'], owned);
  const used = new Set([
    ...shown,
    ...idsIn(
      ['file'],
      drawings.filter(({ id }) => shown.has(id)),
    ),
  ]);
  return [
    note(
      'documents-without-owner',
      'Documents belong to no concept and no question',
      documents
        .filter(({ id }) => !owners.has(id))
        .map(({ id, plainText }) => `${id}: ${plainText.trim().slice(0, 60) || 'empty'}`),
    ),
    note(
      'unused-drawings',
      'Drawings are in no document that is in use',
      drawings.filter(({ id }) => !shown.has(id)).map(({ id }) => id),
    ),
    note(
      'unused-files',
      'Files are in nothing that is in use',
      records.attachments
        .filter(({ id }) => !used.has(id))
        .map((file) => `${file.id}: ${'name' in file ? file.name : ''}`),
    ),
  ];
}
