import { z } from '@hono/zod-openapi';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { newSubpageSchema, subpageChangeSchema } from '../../subpages/schema';
import { newSubpage, subpageChange } from '../../subpages/subpages';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveSubpageTool = defineChange({
  name: 'save_subpage',
  title: 'Save a subpage',
  description:
    'Creates a subpage in Knowledge, Questions or Boards, or changes one that exists: with `id`, only the fields that you send. The app calls it a page. It is like a drawer that the user fills by hand, for example "Java" with "Concurrency" in it; there are two levels at most. `of` is needed for a new one and cannot change. To put something on a subpage, change its `subpageIds` with save_concepts, save_questions or save_board. Only do any of this when the user asks for it.',
  effect: 'changes',
  about: 'subpages',
  input: z.strictObject({ ...which, ...newSubpageSchema.partial().shape }),
  covers: ['POST /subpages', 'PATCH /subpages/{id}'],
  run({ editor, origin, space }, subpage) {
    const { load, change } = placed('', () =>
      saveOne(
        subpage,
        { fields: newSubpageSchema, step: newSubpage },
        { fields: subpageChangeSchema, step: subpageChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, of, name } = change(copy);
        return { id, version, name, url: urlOf({ origin, space }, PATHS.subpage(of, id)) };
      },
    });
  },
});
