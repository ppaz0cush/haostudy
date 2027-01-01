import { z } from '@hono/zod-openapi';
import { SUBPAGE_SCOPES } from '@/domain';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { newViewSchema, viewChangeSchema } from '../../views/schema';
import { newView, viewChange } from '../../views/views';
import { PATHS, urlOf } from '../addresses';
import { filterOf, viewFilterOf } from '../lists';
import { defineChange } from '../tool';
import { filtersOf } from './list-records';
import { saveOne, which } from './saving';

const inLists = filtersOf(SUBPAGE_SCOPES);
const filters = {
  text: inLists.text,
  topicIds: inLists.topicIds,
  topicMatch: inLists.topicMatch,
  conceptIds: inLists.conceptIds,
  conceptMatch: inLists.conceptMatch.meta({
    description: 'For questions, boards. Like `topicMatch`',
  }),
  status: inLists.status,
  priority: inLists.priority,
  confidence: inLists.confidence,
  notReviewedForDays: inLists.notReviewedForDays,
  document: inLists.document,
  answer: inLists.answer,
  isolated: inLists.isolated,
  updated: inLists.updated,
  created: inLists.created,
  archived: z.enum(['no', 'yes']).optional().meta({
    description: 'For concepts, questions. yes: only what is archived. Otherwise only what is not',
  }),
  // The answer repeats it, and has to fit.
  advanced: z.string().max(10_000).optional().meta({
    description: 'For concepts, questions, boards. The same JSON as in list_records',
  }),
};
const { filter: _, ...others } = newViewSchema.partial().shape;

export const saveViewTool = defineChange({
  name: 'save_view',
  title: 'Save a view',
  description: `Creates a view, or changes one that exists: with \`id\`, only the fields that you send. A view is a tab above the table in Knowledge (concepts), Questions or Boards. It keeps filters, columns, sorting and grouping under a name, and always shows what fits them at that moment. With \`display\` "board", it shows cards in columns instead of rows, one column for each value of \`groupBy\`, and the user moves them from one to another. Only do this when the user asks for it.

1. Look for the ids of topics and concepts (search, list_records).
2. Try the filters with list_records: \`kind\` is what \`of\` is here, and they have the same names. What it lists is what the view will show, with \`timeZone\` also for \`updated\` and \`created\`: a view takes the days of the user. \`needsPractice\` is not possible in a view; \`confidence\` [0,1,2,3] says the same.
3. Save them here. A filter that you do not send stays as it is; an empty list, an empty text or 0 takes it away.

Only questions are practiced, not concepts. So "everything about Kafka that I have not practiced for a month" is a view of questions with \`topicIds\` of Kafka and \`notReviewedForDays\` 30, which includes those never practiced. Tell the user when you had to choose questions instead of concepts.

A page without saved views shows one with the name "All". It stays beside the first one that you save; to change it, save one with this name. \`of\` and \`subpageId\` cannot change later. If the user has this view open, he keeps seeing what he saw, and "Reset" beside it shows the saved one. delete_records deletes a view.`,
  effect: 'changes',
  about: 'savedViews',
  input: z.strictObject({ ...which, ...others, ...filters }),
  covers: ['POST /views', 'PATCH /views/{id}'],
  run({ editor, origin, space }, { id, version, ...given }) {
    const { load, change } = placed('', () => {
      const [asked, fields] = [true, false].map((isFilter) =>
        Object.fromEntries(Object.entries(given).filter(([name]) => name in filters === isFilter)),
      );
      const filter = viewFilterOf(asked!);
      return saveOne(
        { id, version, ...fields, ...(filter && { filter }) },
        { fields: newViewSchema, step: newView },
        { fields: viewChangeSchema, step: viewChange },
      );
    });
    return edit(editor, {
      load,
      change: (copy) => {
        const view = change(copy);
        return {
          id: view.id,
          version: view.version,
          name: view.name,
          filter: filterOf(view),
          display: view.display,
          columns: view.columns,
          url: urlOf({ origin, space }, PATHS.view(view)),
        };
      },
    });
  },
});
