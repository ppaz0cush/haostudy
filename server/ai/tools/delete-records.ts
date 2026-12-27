import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { removalOfBoards } from '../../boards/boards';
import { removalOfConcepts } from '../../concepts/concepts';
import { removalOfConnections } from '../../connections/connections';
import { removalOfKinds } from '../../connections/kinds';
import { removalOfQuestions } from '../../questions/questions';
import { describeDeletion, type Removal } from '../../shared/deletion';
import { edit } from '../../shared/edit';
import { NAMES, requireRecord } from '../../shared/references';
import { withIds } from '../../shared/selection';
import { within } from '../../shared/steps';
import { removalOfSubpages } from '../../subpages/subpages';
import { removalOfTemplates } from '../../templates/templates';
import { removalOfTopics } from '../../topics/topics';
import { removalOfViews } from '../../views/views';
import { defineChange } from '../tool';
import { MOST_AT_ONCE } from './saving';

/** In this order: what can go together with something else is deleted before it. */
const REMOVALS = {
  relationships: removalOfConnections,
  relationshipTypes: removalOfKinds,
  concepts: removalOfConcepts,
  questions: removalOfQuestions,
  boards: removalOfBoards,
  topics: removalOfTopics,
  // Before the subpages, which take theirs along.
  savedViews: removalOfViews,
  subpages: removalOfSubpages,
  templates: removalOfTemplates,
} satisfies Partial<Record<TableName, (ids: readonly Id[]) => Removal>>;
type Table = keyof typeof REMOVALS;
const TABLES = Object.keys(REMOVALS) as Table[];
const tableOf = (type: string) => TABLES.find((table) => NAMES[table] === type)!;

export const deleteRecordsTool = defineChange({
  name: 'delete_records',
  title: 'Delete',
  description: `Puts up to ${MOST_AT_ONCE} things into the trash, all of them or none. Only for things that the user has named himself. If he leaves it to you which ones, as in "what I do not need", do not choose: show him a list, and delete after he has answered. This goes with it:
- a concept takes its text, its connections and its places on boards along; its questions stay
- a question takes its answer and all practice along
- a board: only the picture; its concepts and connections stay
- a topic: its concepts, questions and boards stay, without this topic
- a subpage takes the subpages in it along; what is on them stays
- a kind of connection: its connections stay, as "related to", the only kind that cannot be deleted
- a view: what it shows stays; the last one of a page cannot be deleted
- a template: the texts that were started with it stay
To take a concept off a board, use save_board. To put a concept or question out of sight without deleting it, set \`archived\` with save_concepts or save_questions. Everything stays in the trash until the user empties it, and he can restore it there.`,
  effect: 'deletes',
  input: z.strictObject({
    records: z
      .array(
        z.strictObject({
          type: z.enum(TABLES.map((table) => NAMES[table])).meta({ description: 'What it is' }),
          id: z.string().meta({ description: 'Its id, from another answer' }),
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to delete, in one step' }),
  }),
  covers: [
    'DELETE /connections/{id}',
    'DELETE /connection-kinds/{id}',
    'DELETE /concepts/{id}',
    'DELETE /questions/{id}',
    'DELETE /boards/{id}',
    'DELETE /topics/{id}',
    'DELETE /subpages/{id}',
    'DELETE /views/{id}',
    'DELETE /templates/{id}',
  ],
  run({ editor, origin }, { records }) {
    const wanted = records.map(({ type, id }) => ({ table: tableOf(type), id }));
    const removals = TABLES.flatMap((table) => {
      const ids = wanted.filter((it) => it.table === table).map(({ id }) => id);
      if (ids.length === 0) return [];
      const { load, change } = REMOVALS[table]([...new Set(ids)]);
      return [{ load: [withIds(table, ids), ...load], change }];
    });
    return edit(editor, {
      load: removals.flatMap(({ load }) => load),
      change: (copy) => {
        wanted.forEach(({ table, id }, index) =>
          within(`records.${index}`, () => requireRecord(copy, table, id)),
        );
        for (const { change } of removals) change(copy);
        const { deleted, changed } = describeDeletion(copy);
        return {
          deleted: countTypes(deleted),
          changed: countTypes(changed),
          note: 'Everything that was deleted is in the trash, where the user can restore it',
          url: `${origin}/trash`,
        };
      },
    });
  },
});

const countTypes = (records: readonly { type: string }[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const { type } of records) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
};
