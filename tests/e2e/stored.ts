import { sceneOf, type Drawn } from '../../server/testing/scene.ts';
import type { Elsewhere, TestServer } from './server.ts';

/** What the server has stored, and changes that come from somewhere else than the page. */
type Row = Record<string, unknown>;

const CURRENT = "(SELECT id FROM workspaces WHERE status = 'current')";

/** The texts of all drawings, for what a picture alone does not tell. */
export async function storedTexts({ db }: TestServer): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT plain_text AS text FROM drawings WHERE workspace_id = ${CURRENT}`)
    .all();
  return results.map(({ text }) => String(text)).toSorted((a, b) => a.localeCompare(b));
}

/** Brings the records of a table into a state that the server would never cause, or only after a long time. */
export async function changeRows({ db }: TestServer, statement: string): Promise<void> {
  // The database also contains the original from which every test gets its data.
  await db.prepare(`${statement} WHERE workspace_id = ${CURRENT}`).run();
}

/** Nobody knows about changes made with SQL, so every browser has to load everything again (`LOAD_AGAIN` on the server). */
export async function loadAgain({ db }: TestServer): Promise<void> {
  await db
    .prepare(
      "UPDATE workspaces SET head = 'changed with SQL', log_head = 'changed with SQL', log_revision = revision WHERE status = 'current'",
    )
    .run();
}

export async function readStored(server: Elsewhere, table: string, id: string): Promise<Row> {
  const workspace = await server.request<{ id: string }>('GET', '/workspace');
  const path = `/workspaces/${workspace.id}/records/${table}/${id}`;
  return (await server.request<{ value: Row }>('GET', path)).value;
}

/** Stores records that are new, as another computer does. */
export async function createElsewhere(
  server: Elsewhere,
  table: string,
  ...values: Row[]
): Promise<void> {
  const { id, ...since } = await server.request<{ id: string }>('GET', '/workspace');
  const changes = values.map((value) => ({ table, id: value['id'], value }));
  const body = { since, batch: crypto.randomUUID(), changes };
  await server.saveFromBrowser(`/workspaces/${id}/changes`, body);
}

/** Stores a record as another computer does. The page learns about it when it saves or asks the next time. */
export async function saveElsewhere(
  server: Elsewhere,
  table: string,
  id: string,
  change: (record: Row) => Row,
): Promise<Row> {
  for (let attempt = 1; ; attempt++) {
    const { id: workspaceId, ...since } = await server.request<{ id: string }>('GET', '/workspace');
    const value = change(await readStored(server, table, id));
    const changes = [{ table, id, value }];
    try {
      const body = { since, batch: crypto.randomUUID(), changes };
      await server.saveFromBrowser(`/workspaces/${workspaceId}/changes`, body);
      return value;
    } catch (error) {
      // The page may have saved something in the meantime.
      if (attempt === 5) throw error;
    }
  }
}

export const DATES = {
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};
const shared = { ...DATES, description: '', topicIds: [], subpageIds: [], datesSetAt: null };
/** Records as another browser stores them. Their ids are known from their keys. */
export const newConcept = (key: string, title: string, priority = 'medium') => ({
  ...shared,
  id: `cpt_${key}`,
  title,
  priority,
  status: 'new',
  documentId: null,
  archivedAt: null,
});
export const newBoard = (key: string, name: string, priority = 'low') => ({
  ...shared,
  id: `brd_${key}`,
  name,
  priority,
  hiddenRelationshipIds: [],
  drawingIds: [],
  isMindmap: false,
});
export const newPlace = (boardKey: string, conceptKey: string, x: number) => ({
  ...DATES,
  id: `nod_${boardKey}-${conceptKey}`,
  boardId: `brd_${boardKey}`,
  conceptId: `cpt_${conceptKey}`,
  x,
  y: 0,
  width: 160,
  height: 48,
  shape: 'rectangle',
  color: null,
  frameId: null,
});

/** As another computer stores it, or gets it back from the history. Whoever shows it first makes the picture. */
const drawingWith = (id: string, drawn: readonly Drawn[]): Row => {
  const content = sceneOf(drawn);
  const at = new Date().toISOString();
  return {
    id,
    content: JSON.stringify(content),
    preview: null,
    conflicts: '[]',
    plainText: content.plainText,
    createdAt: at,
    updatedAt: at,
  };
};

/** Something new is drawn on another computer, at the end of a concept's text. */
export async function drawInText(
  server: Elsewhere,
  { id, into }: { id: string; into: string },
  drawn: readonly Drawn[],
): Promise<void> {
  await createElsewhere(server, 'drawings', drawingWith(id, drawn));
  const blocks = [{ type: 'drawing', props: { drawingId: id } }];
  await server.request('POST', `/documents/${into}/blocks`, { blocks });
}

/** Somebody makes a board that is a drawing on another computer. */
export async function drawBoard(
  server: Elsewhere,
  { id, name, priority = 'low' }: { id: string; name: string; priority?: string },
  drawn: readonly Drawn[],
): Promise<{ drawingId: string }> {
  const drawing = drawingWith(`drw_${id}`, drawn);
  await createElsewhere(server, 'drawings', drawing);
  await createElsewhere(server, 'boards', {
    id,
    name,
    description: '',
    topicIds: [],
    subpageIds: [],
    priority,
    hiddenRelationshipIds: [],
    drawingIds: [drawing['id']],
    isMindmap: false,
    datesSetAt: null,
    createdAt: drawing['createdAt'],
    updatedAt: drawing['createdAt'],
  });
  return { drawingId: String(drawing['id']) };
}

/** A mindmap as it is stored: every branch with the one above it. */
export function mindmapWith(id: string, branches: readonly object[], more: object = {}): Row {
  const plainText = branches.map((one) => ('text' in one ? String(one.text) : '')).join('\n');
  const scene = { branches, lines: [], ...more };
  const content = { format: 'mindmap', formatVersion: 1, scene, files: {}, plainText };
  const at = new Date().toISOString();
  return {
    id,
    content: JSON.stringify(content),
    preview: null,
    conflicts: '[]',
    plainText,
    createdAt: at,
    updatedAt: at,
  };
}

/** Somebody makes a board that is a mindmap on another computer. */
export async function storeMindmap(
  server: Elsewhere,
  { id, drawingId, name }: { id: string; drawingId: string; name: string },
  branches: readonly object[],
  more: object = {},
): Promise<void> {
  await createElsewhere(server, 'drawings', mindmapWith(drawingId, branches, more));
  await createElsewhere(server, 'boards', {
    ...newBoard(id.replace('brd_', ''), name),
    drawingIds: [drawingId],
    isMindmap: true,
  });
}

/** Replaces everything that is drawn there. The picture from before does not come along. */
export const redraw = (server: Elsewhere, id: string, drawn: readonly Drawn[]): Promise<Row> =>
  saveElsewhere(server, 'drawings', id, ({ createdAt }) => ({
    ...drawingWith(id, drawn),
    createdAt,
  }));

/** Adds blocks at the end of a concept's document that cannot be entered by hand. */
export async function addStoredBlocks(
  server: Elsewhere,
  conceptId: string,
  added: readonly unknown[],
): Promise<unknown[]> {
  const { documentId } = await readStored(server, 'concepts', conceptId);
  const { blocks } = await saveElsewhere(server, 'documents', String(documentId), (document) => ({
    ...document,
    blocks: JSON.stringify([...JSON.parse(String(document.blocks)), ...added]),
  }));
  return JSON.parse(String(blocks));
}

/**
 * Removes the text of a concept or question as if it had got lost. The database refuses that while something refers to
 * it, so the reference goes as well. A page that is open does not know, and still expects the text. Returns its id.
 */
export async function loseText(
  { db }: TestServer,
  table: 'concepts' | 'questions',
  id: string,
): Promise<string> {
  const column = table === 'concepts' ? 'document_id' : 'answer_document_id';
  const row = `workspace_id = ${CURRENT} AND id = ?1`;
  const { results } = await db
    .prepare(`SELECT ${column} AS text FROM ${table} WHERE ${row}`)
    .bind(id)
    .all();
  const textId = String(results[0]!.text);
  await db.batch([
    db.prepare(`UPDATE ${table} SET ${column} = NULL WHERE ${row}`).bind(id),
    db.prepare(`DELETE FROM documents WHERE ${row}`).bind(textId),
  ]);
  return textId;
}
