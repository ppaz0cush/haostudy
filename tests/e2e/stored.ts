import { sceneOf, type Drawn } from '../../server/testing/scene.ts';
import type { Elsewhere, TestServer } from './server.ts';

/** What the server has stored, and changes that come from somewhere else than the page. */
type Row = Record<string, unknown>;

const CURRENT = "(SELECT id FROM workspaces WHERE status = 'current')";

/** The texts of all drawings of a test, and not those of the example content. A picture alone does not tell them. */
export async function storedTexts({ db }: TestServer): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT plain_text AS text FROM drawings WHERE workspace_id = ${CURRENT}
         AND updated_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hour')`,
    )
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
/** As another computer stores it, or gets it back from the history. Whoever shows it first makes the picture. */
export const drawingWith = (id: string, drawn: readonly Drawn[]): Row => {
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
  const block = {
    id: crypto.randomUUID(),
    type: 'drawing',
    props: { drawingId: id },
    children: [],
  };
  await addStoredBlocks(server, into, [block]);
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

/** Somebody makes a concept with a mindmap on its page on another computer. */
export async function storeMindmap(
  server: Elsewhere,
  { id, drawingId, title }: { id: string; drawingId: string; title: string },
  branches: readonly object[],
  more: object = {},
): Promise<void> {
  await createElsewhere(server, 'drawings', mindmapWith(drawingId, branches, more));
  await createElsewhere(server, 'concepts', {
    ...(await readStored(server, 'concepts', 'cpt_raft')),
    ...DATES,
    id,
    title,
  });
  await addStoredBlocks(server, id, [
    { id: 'map', type: 'drawing', props: { drawingId }, children: [] },
  ]);
}

/** Replaces everything that is drawn there. The picture from before does not come along. */
export const redraw = (server: Elsewhere, id: string, drawn: readonly Drawn[]): Promise<Row> =>
  saveElsewhere(server, 'drawings', id, ({ createdAt }) => ({
    ...drawingWith(id, drawn),
    createdAt,
  }));

/** Adds blocks at the end of a page that cannot be entered by hand, or begins one with them. */
export async function addStoredBlocks(
  server: Elsewhere,
  conceptId: string,
  added: readonly unknown[],
): Promise<unknown[]> {
  const { documentId } = await readStored(server, 'concepts', conceptId);
  if (!documentId) {
    const id = `doc_${conceptId}`;
    const stored = {
      format: 'blocks',
      formatVersion: 1,
      blocks: JSON.stringify(added),
      plainText: '',
    };
    await createElsewhere(server, 'documents', { id, ...stored, ...DATES });
    await saveElsewhere(server, 'concepts', conceptId, (concept) => ({
      ...concept,
      documentId: id,
      updatedAt: new Date().toISOString(),
    }));
    return [...added];
  }
  const { blocks } = await saveElsewhere(server, 'documents', String(documentId), (document) => ({
    ...document,
    blocks: JSON.stringify([...JSON.parse(String(document.blocks)), ...added]),
  }));
  return JSON.parse(String(blocks));
}

/**
 * Removes the text of a concept as if it had got lost. The database refuses that while something refers to
 * it, so the reference goes as well. A page that is open does not know, and still expects the text. Returns its id.
 */
export async function loseText({ db }: TestServer, id: string): Promise<string> {
  const row = `workspace_id = ${CURRENT} AND id = ?1`;
  const { results } = await db
    .prepare(`SELECT document_id AS text FROM concepts WHERE ${row}`)
    .bind(id)
    .all();
  const textId = String(results[0]!.text);
  await db.batch([
    db.prepare(`UPDATE concepts SET document_id = NULL WHERE ${row}`).bind(id),
    db.prepare(`DELETE FROM documents WHERE ${row}`).bind(textId),
  ]);
  return textId;
}

/** A concept with nothing but a name and a page, as it is stored. Its text has the id `doc_<id>`. */
export const conceptWith = (id: string, title: string, more: object = {}) => ({
  id,
  title,
  otherNames: [],
  topicIds: [],
  status: 'editing',
  priority: 'medium',
  missed: '',
  lastResult: null,
  practicedAt: null,
  practiceCount: 0,
  values: {},
  datesSetAt: null,
  typeId: null,
  documentId: `doc_${id}`,
  ...DATES,
  ...more,
});
