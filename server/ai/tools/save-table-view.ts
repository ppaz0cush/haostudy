import { z } from '@hono/zod-openapi';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { newTableViewSchema, tableViewChangeSchema } from '../../table-views/schema';
import { newTableView, tableViewChange } from '../../table-views/table-views';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveTableViewTool = defineChange({
  name: 'save_table_view',
  title: 'Save a table view',
  description: `Creates a table view in a folder, or changes one that exists: with \`id\`, only what you send. It is a tab with a list of concepts, which always shows what fits its filter at that moment. Only do it when the user asks for it or agrees.

1. Look for the folder, the topics and the fields (get_overview).
2. Try the filter with list_records and \`kind\` concepts: it has the same inputs with the same names. What it lists is what the table view will show. Days are those of the user here.
3. Save it here. A new one needs \`folderId\` and \`name\`. A filter that you do not send stays as it is; an empty list or an empty text takes it away. Lists are replaced as a whole, so read the table view first (fetch), and send its \`version\` along.

For example, "my Kafka questions that I do not know well": \`type\` ["question"], \`topicIds\` of Kafka, \`result\` ["no", "partly"], \`columns\` ["title", "result", "practiced", "missed"], \`sortBy\` [{"column": "result"}]. In Tech, each table view has a button to practice what it shows.

If the user has this table view open, it changes before his eyes. delete_records deletes one, and no concept with it.`,
  effect: 'changes',
  input: z.strictObject({ ...which, ...tableViewChangeSchema.shape }),
  covers: ['POST /table-views', 'PATCH /table-views/{id}'],
  run({ editor, origin, space }, view) {
    const { load, change } = placed('', () =>
      saveOne(
        view,
        { fields: newTableViewSchema, step: newTableView },
        { fields: tableViewChangeSchema, step: tableViewChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { createdAt: _, updatedAt: __, order: ___, ...saved } = change(copy);
        return { ...saved, url: urlOf({ origin, space }, PATHS.tableView(saved)) };
      },
    });
  },
});
