import { z } from '@hono/zod-openapi';
import { fieldChange, newField } from '../../fields/fields';
import { fieldChangeSchema, newFieldSchema } from '../../fields/schema';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

const { name, choices, order, holds, isMultiple, tableViewId } = newFieldSchema.shape;

export const saveFieldTool = defineChange({
  name: 'save_field',
  title: 'Save a field or a type',
  description: `Creates a field that every concept can have from then on, such as "Difficulty" with the choices easy and hard, or changes one that exists: with \`id\`, only what you send. Only do it when the user asks for it or agrees. get_overview has all fields with their choices.

With \`choices\` you add choices, or change those whose \`id\` you send; all others stay. To add a type of concepts, such as "book", send \`id\` "fld_type" and the new choice. What a field holds can never be changed. To give concepts a value in a field, use save_concepts with \`fields\`. Only the table view \`tableViewId\` shows a new field as a column; for others, change their \`columns\` with save_table_view. delete_records deletes a field or a choice.`,
  effect: 'changes',
  input: z.strictObject({
    id: which.id,
    version: which.version,
    name: name.optional(),
    holds: holds.optional().meta({ description: `Needed for a new one. ${holds.description}` }),
    isMultiple,
    choices,
    tableViewId,
    order,
  }),
  covers: ['POST /fields', 'PATCH /fields/{id}'],
  run({ editor, origin, space }, field) {
    const { load, change } = placed('', () =>
      saveOne(
        field,
        { fields: newFieldSchema, step: newField },
        { fields: fieldChangeSchema, step: fieldChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { createdAt: _, updatedAt: __, ...saved } = change(copy);
        return { ...saved, url: urlOf({ origin, space }, PATHS.field(saved.id)) };
      },
    });
  },
});
