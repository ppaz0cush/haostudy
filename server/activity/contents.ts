import { migrateRecord, type ContentTable, type RecordChange, type WireRecords } from '@/contract';
import {
  documentToPlainText,
  isSameContent,
  nowIso,
  referencedDrawingIds,
  takeBackText,
  type DocBlock,
  type Id,
} from '@/domain';
import { decompress } from '../history/versions';
import { ApiError } from '../http/errors';
import { SQL } from '../records/statements';
import { inShort } from './in-short';
import {
  exists,
  groupNotes,
  isAsLeft,
  type Note,
  type Outline,
  type Remainder,
  type Thing,
} from './outline';
import { clueOfContent, type Clue } from './reasons';

type Version = readonly [table: ContentTable, id: Id, revision: number | string | null];
/** How a batch has written a text or drawing; undefined when this version is not there any more. */
type Contents = <K extends ContentTable>(
  table: K,
  id: Id,
  revision: Version[2],
) => WireRecords[K] | undefined;

async function readContents(
  db: D1Database,
  workspaceId: Id,
  versions: readonly Version[],
): Promise<Contents> {
  const wanted = JSON.stringify(
    versions.flatMap(([table, id, revision]) =>
      revision === null ? [] : [[table, id, Number(revision)]],
    ),
  );
  const tables = [...new Set(versions.map(([table]) => table))];
  const results =
    tables.length === 0
      ? []
      : await db.batch<{ name: string; version: number | null; record: string | number[] }>(
          [
            `SELECT v.table_name || ' ' || v.record_id || ' ' || v.revision AS name, v.data_version AS version, v.record
             FROM json_each(?2) r CROSS JOIN content_versions v ON v.workspace_id = ?1
             AND v.table_name = r.value->>0 AND v.record_id = r.value->>1 AND v.revision = r.value->>2`,
            // The present one is not among the versions.
            ...tables.map(
              (table) =>
                `SELECT '${table} ' || t.id || ' ' || t.revision AS name, NULL AS version, ${SQL[table].record} AS record
                 FROM json_each(?2) r CROSS JOIN ${table} t ON t.workspace_id = ?1
                 AND '${table}' = r.value->>0 AND t.id = r.value->>1 AND t.revision = r.value->>2`,
            ),
          ].map((statement) => db.prepare(statement).bind(workspaceId, wanted)),
        );
  const found = new Map(
    await Promise.all(
      results
        .flatMap((result) => result.results)
        .map(async ({ name, version, record }) => {
          const value = JSON.parse(await decompress(record)) as object;
          const table = name.split(' ')[0] as ContentTable;
          return [name, version ? migrateRecord(table, value, version) : value] as const;
        }),
    ),
  );
  return (table, id, revision) =>
    found.get(`${table} ${id} ${revision}`) as WireRecords[typeof table] | undefined;
}

const toBlocks = ({ blocks }: { blocks: string }) => JSON.parse(blocks) as DocBlock[];

/** Where somebody has worked in what the job has created: `drawings`, and things in whose `texts`. */
export interface WorkedOn {
  drawings: ReadonlySet<Id>;
  texts: ReadonlySet<Id>;
}

/**
 * That something was saved again does not say that somebody has worked on it. Browsers add a picture to a drawing that they
 * show, and complete the blocks of a text.
 */
export async function findWorkedOn(
  db: D1Database,
  { workspace, notes }: Outline,
  things: readonly Thing[],
): Promise<WorkedOn> {
  const owners = new Map(
    things.flatMap((it) => (exists(it) && it.documentId ? [[it.documentId, it.id]] : [])),
  );
  const begun = groupNotes(notes).filter(
    ([latest, ...earlier]) =>
      !(earlier.at(-1) ?? latest!).wasThere &&
      latest!.now !== null &&
      (latest!.table === 'drawings' || owners.has(latest!.id)),
  );
  // Of what somebody has changed in between, there are several notes.
  const savedAgain = begun.filter((history) => history.length === 1 && !isAsLeft(history));
  const contents = await readContents(
    db,
    workspace.id,
    savedAgain.flatMap(([latest]) => {
      const { table, id, after, now } = latest!;
      return [after, now].map((revision) => [table as ContentTable, id, revision] as const);
    }),
  );
  const isUntouched = (history: readonly Note[]): boolean => {
    const { table, id, after, now } = history[0]!;
    if (history.length > 1 || isAsLeft(history)) return history.length === 1;
    const [left, found] = [after, now].map((it) => contents(table as ContentTable, id, it));
    if (!left || !found) return false;
    if ('content' in left) return 'content' in found && left.content === found.content;
    return 'blocks' in found && isSameContent(toBlocks(left), toBlocks(found));
  };
  const untouched = new Set(begun.filter(isUntouched).map(([latest]) => latest!.id));
  const drawings = begun.flatMap(([latest]) =>
    latest!.table === 'drawings' && !untouched.has(latest!.id) ? latest!.id : [],
  );
  const texts = [...owners.keys()];
  const returned = await findReturned(db, workspace.id, notes, things);
  // Somebody else has begun those that are not known here.
  const changed = texts.filter((id) => !untouched.has(id) && !returned.has(id));
  const showing = await findShowing(db, workspace.id, texts, drawings);
  return {
    drawings: new Set(drawings),
    texts: new Set([...changed, ...showing].map((id) => owners.get(id)!)),
  };
}

/** The texts with which something has come back, when nobody else has written in them or drawn in their drawings since. */
async function findReturned(
  db: D1Database,
  workspaceId: Id,
  notes: readonly Note[],
  things: readonly Thing[],
): Promise<ReadonlySet<Id>> {
  const histories = new Map(groupNotes(notes).map((history) => [history[0]!.id, history]));
  const returned = new Map(
    things.filter(exists).flatMap((thing) => {
      const { documentId, first } = thing.notes.at(-1)!;
      const wasWritten = documentId && (histories.get(documentId)?.at(-1)!.wasThere ?? true);
      return wasWritten && documentId === thing.documentId ? [[documentId, first]] : [];
    }),
  );
  if (returned.size === 0) return new Set();
  const { results } = await db
    .prepare(
      `WITH texts AS MATERIALIZED (
         SELECT t.id, t.revision, t.blocks, r.value->>1 AS since FROM json_each(?2) r
         CROSS JOIN documents t ON t.workspace_id = ?1 AND t.id = r.value->>0)
       SELECT id AS text, id, since FROM texts WHERE revision > since
       UNION ALL SELECT t.id, d.id, t.since FROM texts t CROSS JOIN json_tree(t.blocks) part
         CROSS JOIN drawings d ON d.workspace_id = ?1 AND d.id = part.value
         WHERE part.key = 'drawingId' AND d.revision > t.since`,
    )
    .bind(workspaceId, JSON.stringify([...returned]))
    .all<{ text: Id; id: Id; since: number }>();
  for (const { text, id, since } of results) {
    const history = histories.get(id);
    const isOwn = history && isAsLeft(history) && Number(history[0]!.before) <= since;
    if (!isOwn) returned.delete(text);
  }
  return new Set(returned.keys());
}

/** Those of the texts that show one of the drawings. */
async function findShowing(
  db: D1Database,
  workspaceId: Id,
  documents: readonly Id[],
  drawings: readonly Id[],
): Promise<Id[]> {
  if (documents.length === 0 || drawings.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT t.id, t.blocks FROM json_each(?2) r CROSS JOIN documents t ON t.workspace_id = ?1 AND t.id = r.value
       WHERE EXISTS (SELECT 1 FROM json_each(?3) d WHERE instr(t.blocks, d.value) > 0)`,
    )
    .bind(workspaceId, JSON.stringify(documents), JSON.stringify(drawings))
    .all<{ id: Id; blocks: string }>();
  return results
    .filter((text) => referencedDrawingIds(toBlocks(text)).some((id) => drawings.includes(id)))
    .map(({ id }) => id);
}

/** What becomes of records when something is taken back, and of what this was not possible. */
export interface TakenBack {
  changes: RecordChange[];
  stays: Map<Note, Remainder>;
  clues: Clue[];
}

/** Takes back what the job has written and drawn in these. */
export async function takeBackContents(
  db: D1Database,
  workspaceId: Id,
  things: readonly Thing[],
  touchedDrawings: ReadonlySet<Id>,
): Promise<TakenBack> {
  const contents = await readContents(
    db,
    workspaceId,
    things.flatMap(({ table, id, now, notes }) =>
      [now, ...notes.flatMap(({ before, after }) => [before, after])].map(
        (revision) => [table as ContentTable, id, revision] as const,
      ),
    ),
  );
  const stays = new Map<Note, Remainder>();
  const changes = things.flatMap((thing): RecordChange[] => {
    const value =
      thing.table === 'documents'
        ? takeBackDocument(thing, contents, touchedDrawings, stays)
        : takeBackDrawing(thing, contents, stays);
    return value ? [{ table: thing.table, id: thing.id, value, keepsVersion: true }] : [];
  });
  const clues = [...stays].flatMap(([note, stay]) =>
    // A block can also stay because of a drawing in it.
    stay.because === 'changed' && touchedDrawings.size === 0
      ? clueOfContent(note, note.after, stay)
      : [],
  );
  return { changes, stays, clues };
}

/** Somebody has saved it between two looks at the database. */
const overtaken = () => new ApiError('behind', 'Something else was saved in the meantime');

const EMPTY = { blocks: '[]', plainText: '' };

function takeBackDocument(
  { id, now, notes }: Thing,
  contents: Contents,
  touchedDrawings: ReadonlySet<Id>,
  stays: Map<Note, Remainder>,
): WireRecords['documents'] | null {
  const found = contents('documents', id, now);
  if (!found) throw overtaken();
  let text: typeof EMPTY = found;
  for (const note of notes) {
    const before = note.wasThere ? contents('documents', id, note.before) : EMPTY;
    const after = contents('documents', id, note.after);
    if (!before || !after) {
      stays.set(note, { because: 'missing' });
      continue;
    }
    const only = note.stayed?.blocks;
    if (text.blocks === after.blocks && touchedDrawings.size === 0 && !only) {
      text = before;
      continue;
    }
    const { blocks, stayed } = takeBackText(toBlocks(before), toBlocks(after), toBlocks(text), {
      touchedDrawings,
      only: only ? new Set(only) : null,
    });
    text = { blocks: JSON.stringify(blocks), plainText: documentToPlainText(blocks) };
    if (stayed.length > 0) {
      stays.set(note, {
        because: 'changed',
        blocks: stayed,
        excerpts: excerptsOf(blocks, new Set(stayed)),
      });
    }
  }
  const { blocks, plainText } = text;
  return blocks === found.blocks ? null : { ...found, blocks, plainText, updatedAt: nowIso() };
}

const MOST_EXCERPTS = 3;

/** How the first of these blocks begin, so that the user recognizes them. */
function excerptsOf(blocks: readonly DocBlock[], ids: ReadonlySet<Id>): string[] {
  const find = (all: readonly DocBlock[]): DocBlock[] =>
    all.flatMap((block) => (ids.has(block.id) ? block : find(block.children)));
  return find(blocks)
    .map((block) => inShort(documentToPlainText([block])))
    .filter((text) => text !== '')
    .slice(0, MOST_EXCERPTS);
}

/** A drawing is one piece, because lines and what they connect cannot be taken apart. */
function takeBackDrawing(
  { id, now, notes }: Thing,
  contents: Contents,
  stays: Map<Note, Remainder>,
): WireRecords['drawings'] | null {
  const found = contents('drawings', id, now);
  if (!found) throw overtaken();
  let drawing = found;
  for (const note of notes) {
    const [before, after] = [note.before, note.after].map((it) => contents('drawings', id, it));
    if (!before || !after) stays.set(note, { because: 'missing' });
    else if (drawing.content === after.content) {
      const { content, plainText } = before;
      // The picture shows what is gone, and the next browser that shows the drawing makes another one.
      drawing = { ...drawing, content, plainText, preview: null };
    } else if (drawing.content !== before.content) stays.set(note, { because: 'changed' });
  }
  return drawing.content === found.content ? null : { ...drawing, updatedAt: nowIso() };
}
