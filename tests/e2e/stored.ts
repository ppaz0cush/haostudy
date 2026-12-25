import type { TestServer } from './server.ts';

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

/** Nobody knows about changes made with SQL. A new head makes every browser load everything again. */
export async function loadAgain({ db }: TestServer): Promise<void> {
  await db
    .prepare("UPDATE workspaces SET head = 'changed with SQL' WHERE status = 'current'")
    .run();
}

export async function readStored(server: TestServer, table: string, id: string): Promise<Row> {
  const workspace = await server.request<{ id: string }>('GET', '/workspace');
  const path = `/workspaces/${workspace.id}/records/${table}/${id}`;
  return (await server.request<{ value: Row }>('GET', path)).value;
}

/** Stores a record as another computer does. The page learns about it when it saves or asks the next time. */
export async function saveElsewhere(
  server: TestServer,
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
      await server.request('POST', `/workspaces/${workspaceId}/changes`, body);
      return value;
    } catch (error) {
      // The page may have saved something in the meantime.
      if (attempt === 5) throw error;
    }
  }
}

/** Adds blocks at the end of a concept's document that cannot be entered by hand. */
export async function addStoredBlocks(
  server: TestServer,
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
