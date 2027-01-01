import { z } from '@hono/zod-openapi';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { newTemplateSchema, templateChangeSchema } from '../../templates/schema';
import { newTemplate, templateChange } from '../../templates/templates';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { firstText, requireShortEnough, saveOne, textFrom, which, withNotes } from './saving';

const markdown = firstText('What a text starts with');

export const saveTemplateTool = defineChange({
  name: 'save_template',
  title: 'Save a template',
  description: `Creates a template, or changes one that exists: with \`id\`, only the fields that you send. A template is what the user can start a new text with, for one kind of text such as "Design problem": headings in the order in which he wants to think, with nothing below them, or with one line that says what belongs there. list_records with \`kind\` templates has all of them; look there first, because one for the same purpose may exist. Only create or change one when the user asks for it.

To write or change the text of a template that exists, use edit_text with the id of the template. Texts that were started with it before stay as they are, also when it is deleted (delete_records).`,
  effect: 'changes',
  about: 'templates',
  input: z.strictObject({ ...which, ...templateChangeSchema.shape, markdown }),
  covers: ['POST /templates', 'PATCH /templates/{id}'],
  run({ editor, origin, space }, template) {
    requireShortEnough([template.markdown]);
    const notes: string[] = [];
    const { load, change } = placed('', () =>
      saveOne(
        template,
        {
          fields: newTemplateSchema,
          step: ({ markdown: text, ...draft }) =>
            newTemplate({ ...draft, document: textFrom(text, 'markdown', notes) }),
        },
        { fields: templateChangeSchema, step: templateChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, name } = change(copy);
        return withNotes(
          { id, version, name, url: urlOf({ origin, space }, PATHS.template(id)) },
          notes,
        );
      },
    });
  },
});
