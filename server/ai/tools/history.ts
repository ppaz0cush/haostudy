import { z } from '@hono/zod-openapi';
import {
  isContentTable,
  migrateRecord,
  type ContentTable,
  type DrawingThen,
  type RecordHistory,
  type TableName,
  type WireRecords,
} from '@/contract';
import {
  blocksToMarkdown,
  documentIdFor,
  type CollectionName,
  type DocBlock,
  type Id,
} from '@/domain';
import { findDrawingsThen } from '../../history/drawings-then';
import { readEarlier, readHistory, readVersions } from '../../history/records';
import { ApiError } from '../../http/errors';
import { readRecord } from '../../shared/read';
import { NAMES } from '../../shared/references';
import { CURRENT_WORKSPACE, versionAt } from '../../shared/selection';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { readAddress } from '../pages';
import { fitting, MAX_ANSWER, partOf, withShortTexts } from '../size';
import { tableOf } from '../things';
import { changesOf, type Values } from '../things/changes';
import { describeDrawing } from '../../drawings/describe';
import { hasText } from '../things/thing';
import { defineTool } from '../tool';

/** Of which kind something was that does not exist any more. */
const pastTableOf = (db: D1Database, id: Id): Promise<TableName | null> =>
  db
    .prepare(
      `SELECT table_name FROM changes INDEXED BY changes_by_record WHERE workspace_id = ${CURRENT_WORKSPACE}
         AND table_name IN (SELECT value FROM json_each(?2)) AND record_id = ?1 AND before IS NOT NULL
       UNION ALL
       SELECT table_name FROM content_versions WHERE workspace_id = ${CURRENT_WORKSPACE}
         AND table_name IN ('documents', 'drawings') AND record_id = ?1 LIMIT 1`,
    )
    .bind(id, JSON.stringify(Object.keys(NAMES)))
    .first<TableName>('table_name');

/** Something that is kept in versions instead of single changes. */
interface Content {
  table: ContentTable;
  id: Id;
}

function contentOf(table: TableName, id: Id, record: Values): Content | null {
  if (isContentTable(table)) return { table, id };
  if (!hasText(table)) return null;
  const named = record['documentId'] as Id | undefined;
  return { table: 'documents', id: named ?? documentIdFor(id) };
}

/** With the drawings that were on the page then, as `restore` brings them back. */
async function readText(
  db: D1Database,
  workspaceId: string,
  { table, id }: Content,
  revision: number,
): Promise<{ text: string; drawings: readonly DrawingThen[] }> {
  const { current } = await readVersions(db, workspaceId, table, id);
  const isPresent = current?.revision === revision;
  // The text of something deleted stays where it was. No page shows it any more, so this is the only way to it.
  const record = isPresent
    ? (await readRecord(db, table, id)).value
    : await readEarlier(db, workspaceId, table, id, revision);
  if (table === 'drawings') {
    const { content } = record as WireRecords['drawings'];
    return { text: await describeDrawing(db, content), drawings: [] };
  }
  const blocks = JSON.parse((record as WireRecords['documents']).blocks) as DocBlock[];
  return {
    text: blocksToMarkdown(blocks),
    drawings: isPresent ? [] : await findDrawingsThen(db, workspaceId, id, revision),
  };
}

/** One page. `before` belongs to the page before, and says how things were after the first change on this one. */
async function readChanges(
  db: D1Database,
  workspaceId: string,
  table: CollectionName,
  id: Id,
  before: number | undefined,
): Promise<RecordHistory> {
  const page = JSON.parse(
    await readHistory(db, workspaceId, table, id, before && before + 1),
  ) as RecordHistory;
  return {
    ...page,
    states: page.states.map((state) => ({
      ...state,
      value: migrateRecord(table, state.value, state.dataVersion) as typeof state.value,
    })),
  };
}

const ROOM_FOR_VERSIONS = 12_000;
const ROOM_FOR_DRAWINGS = 4_000;

export const getHistoryTool = defineTool({
  name: 'get_history',
  title: 'History',
  description: `How something was before, when it was changed, and by whom: a browser of the user ("Chrome on Windows"), an AI ("AI: ChatGPT"), or a program with a key ("key: Backup"). It also knows what was deleted.

\`changes\` are the changes of its fields, the latest first, with the values before and after. "overruled" is an edit from one computer that a later one from another computer has replaced. \`versions\` are those of its text, or of the drawing; to read one of them, call this again with its \`revision\`. That is also how to read the text of something deleted: \`current\` is how it was at last. \`drawings\` are then those that were on the page, each with the \`revision\` that comes back with it; null: it is as it was, or gone for good if \`writtenAt\` is null as well. Lines and drawings have a history of their own: ask with their ids. A field of the user is called "field:" and its id. To find out what was deleted, begin with list_trash. restore brings back a version or the values of single fields, and needs the present \`version\` for that: of \`current\`, or the one beside \`changes\`.`,
  effect: 'reads',
  input: z.strictObject({
    id: z.string().trim().min(1).max(2_000).meta({
      description: 'The id of anything, also of something deleted, or its address in the app',
    }),
    revision: z.int().min(0).optional().meta({
      description: 'To read this version of the text, see `versions`. Leave it out for the list',
    }),
    from: z.int().min(0).optional().meta({
      description: 'Where to go on in a long text, see `next`. Only with `revision`',
    }),
    before: z.int().min(0).optional().meta({
      description: 'To go on with earlier changes, see `next`. Only without `revision`',
    }),
  }),
  covers: [
    'GET /workspaces/{id}/records/{table}/{recordId}/history',
    'GET /workspaces/{id}/records/{table}/{recordId}/versions',
    'GET /workspaces/{id}/records/{table}/{recordId}/versions/{revision}',
    'GET /workspaces/{id}/records/documents/{recordId}/versions/{revision}/drawings',
  ],
  async run({ env: { DB: db }, origin }, { id: given, revision, from, before }) {
    const id = readAddress(given, origin)?.id ?? given;
    const [workspace, living] = await Promise.all([findCurrentWorkspace(db), tableOf(db, id)]);
    const table = living ?? (await pastTableOf(db, id));
    if (!workspace || !table) {
      throw new ApiError(
        'not_found',
        `HaoStudy knows nothing with the id "${partOf(id, 200).part}", and nothing deleted either. search and list_trash have ids`,
      );
    }
    const { states, next: nextPage } =
      isContentTable(table) || table === 'attachments'
        ? { states: [], next: null }
        : await readChanges(db, workspace.id, table, id, before);
    const found = living ? await readRecord(db, table, id) : null;
    const present = found && (found.value as unknown as Values);
    const latest = present ?? (states[0]?.value as unknown as Values | undefined) ?? {};
    const known = { id, type: NAMES[table], isDeleted: living === null };
    const content = contentOf(table, id, latest);

    if (revision !== undefined) {
      if (!content) throw new ApiError('bad_request', 'revision: this has no text with versions');
      const { text, drawings } = await readText(db, workspace.id, content, revision);
      const { part, next } = partOf(text, MAX_ANSWER - ROOM_FOR_DRAWINGS, from);
      return {
        ...known,
        revision,
        text: part,
        next,
        ...(drawings.length > 0 && { drawings: fitting(drawings, ROOM_FOR_DRAWINGS - 500) }),
      };
    }

    const versions = content && (await readVersions(db, workspace.id, content.table, content.id));
    const changes = withShortTexts(changesOf(table, states, present)).filter(
      (change) => before === undefined || change.revision < before,
    );
    const kept = fitting(changes, MAX_ANSWER - ROOM_FOR_VERSIONS - 1_000);
    const dropped = changes[kept.length];
    // An overruled edit has the revision of the one that did it, and the next page has to begin with both.
    const last = kept.findLast(({ revision: one }) => one !== dropped?.revision) ?? kept.at(-1);
    return {
      ...known,
      name: partOf(String(latest['title'] ?? latest['name'] ?? ''), 500).part,
      ...(found && { version: found.version }),
      changes: kept,
      next: dropped ? last!.revision : nextPage,
      ...(versions && {
        versions: {
          current: versions.current && {
            ...versions.current,
            version: versionAt(content.table, {
              workspaceId: workspace.id,
              revision: versions.current.revision,
              updatedAt: versions.current.writtenAt,
            }),
          },
          earlier: fitting(versions.earlier, ROOM_FOR_VERSIONS),
        },
      }),
    };
  },
});
