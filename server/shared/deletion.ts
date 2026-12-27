import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { named } from '../http/schemas';
import { editRecord, type Editor } from './edit';
import { NAMES } from './references';
import type { Step } from './steps';
import type { WorkingCopy } from './working-copy';

export const namedRecord = z.object({ type: z.enum(Object.values(NAMES)), id: z.string() });

export const deletionSchema = named(
  'Deletion',
  z.object({
    deleted: z.array(namedRecord).meta({
      description: 'Everything that is gone, also what cannot exist without the deleted record',
    }),
    changed: z.array(namedRecord).meta({
      description: 'What stays, but referred to something that is gone',
    }),
  }),
  {
    deleted: [
      { type: 'concept', id: 'cpt_cache_aside' },
      { type: 'connection', id: 'rel_01' },
    ],
    changed: [{ type: 'question', id: 'qst_stale_reads' }],
  },
);
export type Deletion = z.output<typeof deletionSchema>;

/** What a deletion has done to all records, because it can reach further than somebody expects. */
export function describeDeletion(copy: WorkingCopy): Deletion {
  const changes = copy.changes();
  const describe = (gone: boolean) =>
    changes
      .filter(({ value }) => (value === null) === gone)
      .map(({ table, id }) => ({ type: NAMES[table], id }));
  return { deleted: describe(true), changed: describe(false) };
}

/** Shorter than naming all of them, when somebody only wants to know how far it has reached. */
export function countTypes(records: readonly { type: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { type } of records) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
}

/** What deletes records that exist, with everything that refers to them. */
export type Removal = Step<void>;

export const removeRecord = (
  editor: Editor,
  table: TableName,
  id: Id,
  { load, change }: Removal,
): Promise<Deletion> =>
  editRecord(editor, {
    table,
    id,
    load,
    change: (copy) => {
      change(copy);
      return describeDeletion(copy);
    },
  });
