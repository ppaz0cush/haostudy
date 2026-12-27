import { z } from '@hono/zod-openapi';
import { migrateRecord, type TableName, type TrashedRecord, type TrashEntry } from '@/contract';
import { readOwnerless } from '../../history/ownerless';
import { readEntry, readTrash } from '../../history/trash';
import { NAMES } from '../../shared/references';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import { isTold, nameInApi } from '../names';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';

/** With names of this length there is always room for so many. */
const ENTRIES_AT_ONCE = 25;
const ROOM_FOR_NAME = 150;
const RECORDS_AT_ONCE = 200;
const ROOM = MAX_ANSWER - 500;

/** With the names that the other tools use. */
const inWords = (counts: Partial<Record<TableName, number>>) =>
  Object.fromEntries(
    Object.entries(counts).map(([table, number]) => [NAMES[table as TableName], number]),
  );

const describeEntry = ({
  step,
  at,
  actor,
  items,
  itemCount,
  deleted,
  changed,
  texts,
}: TrashEntry) => ({
  entry: step,
  at,
  by: actor,
  items: items.map(({ table, id, name, isBack }) => ({
    type: NAMES[table],
    id,
    name,
    ...(isBack && { isBack }),
  })),
  itemCount,
  deleted: inWords(deleted),
  changed: inWords(changed),
  texts,
});

function describeRecord({ table, id, kind, value, dataVersion }: TrashedRecord) {
  const record = migrateRecord(table, value, dataVersion);
  const fields = Object.entries(record).flatMap(([name, part]) =>
    isTold(table, name) && name !== 'id' ? [[nameInApi(name), part]] : [],
  );
  return {
    type: NAMES[table],
    id,
    was: kind === 'delete' ? 'deleted' : 'changed',
    before: Object.fromEntries(fields) as object,
  };
}

export const listTrashTool = defineTool({
  name: 'list_trash',
  title: 'Trash',
  description: `What was deleted, the latest first. Everything that was deleted in one step is one entry: \`items\` are what was deleted on purpose (the first five of \`itemCount\`), \`deleted\` counts them and everything that went with them, such as the connections of a concept, and \`changed\` what has only lost a reference. restore brings back an entry, as the user can on the page /trash, and nothing leaves the trash by itself.

With \`entry\` you see everything in one of them, as it was. To read a deleted text, use get_history with the id of the concept or question that it belonged to.`,
  effect: 'reads',
  input: z.strictObject({
    entry: z.string().optional().meta({ description: 'Shows everything in this entry' }),
    offset: z.int().min(0).default(0).meta({
      description: 'Only with `entry`: how many to skip, see `next`',
    }),
    after: z.string().optional().meta({
      description: 'Only without `entry`: goes on with earlier deletions, see `next`',
    }),
    withoutOwner: z.boolean().optional().meta({
      description:
        'true: shows the texts and drawings that nothing leads to any more, neither something that exists nor something in the trash. fetch reads them, and restore gives them a place again',
    }),
  }),
  covers: [
    'GET /workspaces/{id}/trash',
    'GET /workspaces/{id}/trash/{step}',
    'GET /workspaces/{id}/ownerless',
  ],
  async run({ env: { DB: db } }, { entry, offset, after, withoutOwner }) {
    const workspace = await findCurrentWorkspace(db);
    if (!workspace) return { entries: [], total: 0, next: null };
    if (withoutOwner) {
      const { items, total } = await readOwnerless(db, workspace.id);
      const all = items.map(({ table, ...item }) => ({ type: NAMES[table], ...item }));
      return { withoutOwner: fitting(all, ROOM), total };
    }
    if (entry) {
      const { records } = JSON.parse(await readEntry(db, workspace.id, entry)) as {
        records: TrashedRecord[];
      };
      const all = withShortTexts(
        records.slice(offset, offset + RECORDS_AT_ONCE).map(describeRecord),
      );
      const kept = fitting(all, ROOM);
      const end = offset + kept.length;
      return {
        entry,
        records: kept,
        total: records.length,
        next: end < records.length ? end : null,
      };
    }
    const { entries, total, next } = await readTrash(db, workspace, after, ENTRIES_AT_ONCE);
    return { entries: withShortTexts(entries.map(describeEntry), ROOM_FOR_NAME), total, next };
  },
});
