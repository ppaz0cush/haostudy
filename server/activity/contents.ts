import { migrateRecord, type ContentTable, type RecordChange, type WireRecords } from '@/contract';
import {
  documentToPlainText,
  isSameContent,
  nowIso,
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

type Content = WireRecords[ContentTable] | undefined;
/** Whether somebody could tell these two apart, apart from pictures of a drawing. */
function saysTheSame(one: Content, other: Content): boolean {
  if (!one || !other) return false;
  if ('content' in one) return 'content' in other && one.content === other.content;
  return 'blocks' in one && 'blocks' in other && isSameContent(toBlocks(one), toBlocks(other));
}

/** Where somebody else has worked in what the job has created, as far as a part of the job needs to know it. */
export interface WorkedOn {
  drawings: ReadonlySet<Id>;
  /** Things in whose text or drawing somebody has worked. */
  things: ReadonlySet<Id>;
  /** Texts and drawings of the whole job in what it has created that are still its own. */
  untouchedTexts: readonly Id[];
}

/**
 * That something was saved again does not say that somebody has worked on it. Browsers add a picture to a drawing that they
 * show, and complete the blocks of a text. So it is compared, but only for this `portion`.
 */
export async function findWorkedOn(
  db: D1Database,
  outline: Outline,
  portion: readonly Thing[],
): Promise<WorkedOn> {
  const { workspace, notes, ownTexts } = outline;
  const drawn = await findDrawn(db, workspace.id, portion);
  const owners = new Map([
    ...portion.flatMap((it): [Id, Id][] =>
      exists(it) && it.documentId ? [[it.documentId, it.id]] : [],
    ),
    ...drawn,
  ]);
  const ownDrawings = new Set(
    groupNotes(notes).flatMap((history) => {
      const { table, id, wasThere } = history.at(-1)!;
      return table === 'drawings' && !wasThere ? id : [];
    }),
  );
  const isOwn = (id: Id) => ownTexts.has(id) || ownDrawings.has(id);
  const texts = [
    ...owners.keys(),
    ...portion.flatMap((it) => (it.table === 'documents' ? it.id : [])),
  ];
  const savedAgain = groupNotes(
    notes.filter(
      ({ table, id, now }) =>
        now !== null && (table === 'drawings' || (table === 'documents' && ownTexts.has(id))),
    ),
  ).filter((history) => !history.at(-1)!.wasThere && !isAsLeft(history));
  const again = new Set(savedAgain.map(([latest]) => latest!.id));
  const showing = await findShowing(
    db,
    workspace.id,
    [...new Set([...ownTexts, ...texts])],
    savedAgain.flatMap(([latest]) => (latest!.table === 'drawings' ? latest!.id : [])),
  );
  const needed = new Set([
    ...owners.keys(),
    ...showing.flatMap(({ text, drawing }) => (texts.includes(text) ? drawing : [])),
  ]);
  const toCompare = savedAgain.filter(([latest]) => needed.has(latest!.id));
  // Of what somebody has changed in between, there are several notes.
  const contents = await readContents(
    db,
    workspace.id,
    toCompare.flatMap(([latest, ...earlier]) => {
      const { table, id, after, now } = latest!;
      if (earlier.length > 0) return [];
      return [after, now].map((revision) => [table as ContentTable, id, revision] as const);
    }),
  );
  const isChanged = ([latest, ...earlier]: readonly Note[]): boolean => {
    const { table, id, after, now } = latest!;
    if (earlier.length > 0) return true;
    const [left, found] = [after, now].map((it) => contents(table as ContentTable, id, it));
    return !saysTheSame(left, found);
  };
  const changed = new Set(toCompare.filter(isChanged).map(([latest]) => latest!.id));
  const showsChanged = new Set(showing.flatMap((it) => (changed.has(it.drawing) ? it.text : [])));
  const returned = await findReturned(db, outline, portion, drawn, isOwn);
  // Somebody else has begun those that are neither its own nor have returned.
  const isWorkedOn = (text: Id) =>
    showsChanged.has(text) || changed.has(text) || !(isOwn(text) || returned.has(text));
  const uncertain = new Set([...again, ...showing.map(({ text }) => text)]);
  return {
    drawings: new Set(
      toCompare.flatMap(([latest]) =>
        latest!.table === 'drawings' && changed.has(latest!.id) ? latest!.id : [],
      ),
    ),
    things: new Set([...owners].flatMap(([text, id]) => (isWorkedOn(text) ? id : []))),
    untouchedTexts: [...ownTexts, ...ownDrawings].filter((text) =>
      owners.has(text) ? !isWorkedOn(text) : !uncertain.has(text),
    ),
  };
}

/** The drawings that the created boards among these are, each with its board. */
async function findDrawn(
  db: D1Database,
  workspaceId: Id,
  portion: readonly Thing[],
): Promise<[drawing: Id, board: Id][]> {
  const boards = portion.flatMap((it) => (it.table === 'boards' && exists(it) ? it.id : []));
  if (boards.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT l.drawing_id AS drawing, l.board_id AS board FROM json_each(?2) r
       CROSS JOIN board_drawings l ON l.workspace_id = ?1 AND l.board_id = r.value`,
    )
    .bind(workspaceId, JSON.stringify(boards))
    .all<{ drawing: Id; board: Id }>();
  return results.map(({ drawing, board }) => [drawing, board]);
}

/** The texts and drawings with which something has come back, when nobody else has written in them or drawn in their drawings since. */
async function findReturned(
  db: D1Database,
  { workspace, notes }: Outline,
  portion: readonly Thing[],
  drawn: readonly [drawing: Id, board: Id][],
  isOwn: (id: Id) => boolean,
): Promise<ReadonlySet<Id>> {
  const histories = new Map(groupNotes(notes).map((history) => [history[0]!.id, history]));
  const drawingOf = new Map(drawn.map(([drawing, board]) => [board, drawing]));
  const returned = new Map(
    portion.filter(exists).flatMap((thing) => {
      const { documentId, first } = thing.notes.at(-1)!;
      const content = drawingOf.get(thing.id) ?? (documentId === thing.documentId && documentId);
      return content && !isOwn(content) ? [[content, first]] : [];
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
         WHERE part.key = 'drawingId' AND d.revision > t.since
       UNION ALL SELECT d.id, d.id, r.value->>1 FROM json_each(?2) r
         CROSS JOIN drawings d ON d.workspace_id = ?1 AND d.id = r.value->>0 WHERE d.revision > r.value->>1`,
    )
    .bind(workspace.id, JSON.stringify([...returned]))
    .all<{ text: Id; id: Id; since: number }>();
  // The job may have worked in it, and this may be taken back already.
  const saved = results.map((it) => {
    const history = histories.get(it.id) ?? [];
    const [note, ...earlier] = history;
    const isByJob = note && earlier.length === 0 && Number(note.before) <= it.since;
    return { ...it, history, note: isByJob ? note : undefined };
  });
  const contents = await readContents(
    db,
    workspace.id,
    saved.flatMap(({ history, note }) =>
      note && !isAsLeft(history)
        ? [note.before, note.after, note.now].map(
            (revision) => [note.table as ContentTable, note.id, revision] as const,
          )
        : [],
    ),
  );
  for (const { text, history, note } of saved) {
    const [found, ...own] = [note?.now, note?.before, note?.after].map(
      (revision) => note && contents(note.table as ContentTable, note.id, revision ?? null),
    );
    const isByJob = note && (isAsLeft(history) || own.some((it) => saysTheSame(it, found)));
    if (!isByJob) returned.delete(text);
  }
  return new Set(returned.keys());
}

/** Which of the texts show which of the drawings. */
async function findShowing(
  db: D1Database,
  workspaceId: Id,
  texts: readonly Id[],
  drawings: readonly Id[],
): Promise<{ text: Id; drawing: Id }[]> {
  if (texts.length === 0 || drawings.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT t.id AS text, d.value AS drawing
       FROM json_each(?2) r CROSS JOIN documents t ON t.workspace_id = ?1 AND t.id = r.value
       CROSS JOIN json_each(?3) d WHERE instr(t.blocks, '"' || d.value || '"') > 0`,
    )
    .bind(workspaceId, JSON.stringify(texts), JSON.stringify(drawings))
    .all<{ text: Id; drawing: Id }>();
  return results;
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
  const pressed = toBlocks(found);
  for (const note of notes) {
    const before = note.wasThere ? contents('documents', id, note.before) : EMPTY;
    const after = contents('documents', id, note.after);
    if (!before || !after) {
      stays.set(note, { because: 'missing' });
      continue;
    }
    const only = note.undone === 1 ? [] : note.stayed?.blocks;
    if (text.blocks === after.blocks && touchedDrawings.size === 0 && !only) {
      text = before;
      continue;
    }
    const { blocks, stayed, deleted } = takeBackText(
      toBlocks(before),
      toBlocks(after),
      toBlocks(text),
      { pressed, touchedDrawings, only: only ? new Set(only) : null },
    );
    text = { blocks: JSON.stringify(blocks), plainText: documentToPlainText(blocks) };
    if (stayed.length + deleted.length > 0) {
      const gone = deleted.map((block) => ({ ...block, children: [] }));
      const ids = [...stayed, ...gone.map((block) => block.id)];
      stays.set(note, {
        because: stayed.length > 0 ? 'changed' : 'deleted',
        blocks: ids,
        excerpts: excerptsOf([...blocks, ...gone], new Set(ids)),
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
