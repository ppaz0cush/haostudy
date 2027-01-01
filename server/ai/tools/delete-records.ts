import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { removalOfConcepts } from '../../concepts/concepts';
import { removalOfChoices, removalOfFields } from '../../fields/fields';
import { removalOfFolders } from '../../folders/folders';
import { removalOfLineKinds } from '../../lines/kinds';
import { removalOfLines } from '../../lines/lines';
import { removalOfResults } from '../../practice/results';
import { countTypes, describeDeletion, type Removal } from '../../shared/deletion';
import { edit } from '../../shared/edit';
import { NAMES, requireRecord } from '../../shared/references';
import { withIds } from '../../shared/selection';
import { within } from '../../shared/steps';
import { removalOfTableViews } from '../../table-views/table-views';
import { removalOfTopics } from '../../topics/topics';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { MOST_AT_ONCE } from './saving';

/** In this order: what can go together with something else is deleted before it. */
const REMOVALS = {
  practiceResults: removalOfResults,
  relationships: removalOfLines,
  relationshipTypes: removalOfLineKinds,
  concepts: removalOfConcepts,
  topics: removalOfTopics,
  choices: removalOfChoices,
  fields: removalOfFields,
  tableViews: removalOfTableViews,
  folders: removalOfFolders,
} satisfies Partial<Record<TableName, (ids: readonly Id[]) => Removal>>;
type Table = keyof typeof REMOVALS;
const TABLES = Object.keys(REMOVALS) as Table[];
const tableOf = (type: string) => TABLES.find((table) => NAMES[table] === type)!;

const PART_OF_A_PAGE =
  'A drawing is a block of a page: edit_text with the action "remove" takes this block away';

export const deleteRecordsTool = defineChange({
  name: 'delete_records',
  title: 'Delete',
  description: `Puts up to ${MOST_AT_ONCE} things into the trash, all of them or none. Only for things that the user has named himself. If he leaves it to you which ones, as in "what I do not need", do not choose: show him a list, and delete after he has answered. This goes with it:
- a concept takes its page with its drawings, its lines and its results along. Concepts that are in its drawings or that it links to stay, unless you name them as well: see preview_deletion. Links to it lead nowhere then
- a line: both concepts stay. It is gone in every graph
- a kind of line: in Tech and in Life at once. Its lines stay and become "related to". fetch says how many that are in each (\`lineCounts\`): tell him before
- a result of practice: as if he had not practiced it that time. The trash does not list it on its own, but undo_ai_job brings it back
- a topic: no concept is deleted. Its concepts get the topic above it, and the topics below it move there
- a field takes its choices along. The values of the concepts are hidden, and come back with it
- a choice: the concepts that had it stay. A type of concepts is a choice, too, of the field "fld_type"; its concepts have no type then
- a folder takes the folders and table views in it along, and no concept
- a table view: no concept
The types "question" and "template" and the kind "related to" cannot be deleted, because the app needs them. Everything stays in the trash until he empties it. He can restore it there, and so can you, with restore.`,
  effect: 'deletes',
  input: z.strictObject({
    records: z
      .array(
        z.strictObject({
          type: z
            .enum(
              TABLES.map((table) => NAMES[table]),
              { error: ({ input }) => (input === NAMES.drawings ? PART_OF_A_PAGE : undefined) },
            )
            .meta({ description: 'What it is. A question or a wiki is a concept' }),
          id: z.string().meta({ description: 'Its id, from another answer' }),
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to delete, in one step' }),
  }),
  covers: [
    'DELETE /concepts/{id}',
    'DELETE /lines/{id}',
    'DELETE /line-kinds/{id}',
    'DELETE /results/{id}',
    'DELETE /topics/{id}',
    'DELETE /fields/{id}',
    'DELETE /choices/{id}',
    'DELETE /folders/{id}',
    'DELETE /table-views/{id}',
  ],
  run({ editor, origin, space }, { records }) {
    const wanted = records.map(({ type, id }) => ({ table: tableOf(type), id }));
    const removals = TABLES.flatMap((table) => {
      const ids = [...new Set(wanted.flatMap((it) => (it.table === table ? [it.id] : [])))];
      if (ids.length === 0) return [];
      const { load, change } = REMOVALS[table](ids);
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
          note: wanted.every(({ table }) => table === 'practiceResults')
            ? 'The trash does not list results on their own. undo_ai_job with this job brings them back'
            : 'Everything that was deleted is in the trash, where the user can restore it',
          url: urlOf({ origin, space }, PATHS.trash),
        };
      },
    });
  },
});
