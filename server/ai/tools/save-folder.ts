import { z } from '@hono/zod-openapi';
import { folderChange, newFolder } from '../../folders/folders';
import { folderChangeSchema, newFolderSchema } from '../../folders/schema';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveFolderTool = defineChange({
  name: 'save_folder',
  title: 'Save a folder',
  description:
    'Creates a folder on the left side of the app, or changes one that exists: with `id`, only what you send. With another `parentId`, it moves there with everything in it. A folder has table views and other folders in it, and no concepts: to show concepts in it, make a table view there with save_table_view, whose filter finds them. Only do it when the user asks for it or agrees: the left side is his order. get_overview has all folders.',
  effect: 'changes',
  input: z.strictObject({ ...which, ...folderChangeSchema.shape }),
  covers: ['POST /folders', 'PATCH /folders/{id}'],
  run({ editor, origin, space }, folder) {
    const { load, change } = placed('', () =>
      saveOne(
        folder,
        { fields: newFolderSchema, step: newFolder },
        { fields: folderChangeSchema, step: folderChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, name, parentId, tableViews } = change(copy);
        const url = urlOf({ origin, space }, PATHS.folder(id));
        return { id, version, name, parentId, tableViews, url };
      },
    });
  },
});
