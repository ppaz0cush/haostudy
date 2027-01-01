import { z } from '@hono/zod-openapi';
import { lineKindChange, newLineKind } from '../../lines/kinds';
import { lineKindChangeSchema, newLineKindSchema } from '../../lines/schema';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveLineKindTool = defineChange({
  name: 'save_line_kind',
  title: 'Save a kind of line',
  description:
    'Creates a kind of line, or changes one that exists: with `id`, only what you send, and all lines of this kind read differently then. A kind is what a line says, such as "uses" (from the other side: "used by"). Tech and Life have the same kinds, so this changes both. The user knows all of them, so only create one when he asks for it or agrees, and first look whether one fits (get_overview). Words for a single line need no kind: `label` of save_lines. delete_records deletes one, and its lines become "related to".',
  effect: 'changes',
  input: z.strictObject({ ...which, ...lineKindChangeSchema.shape }),
  covers: ['POST /line-kinds', 'PATCH /line-kinds/{id}'],
  run({ editor, origin, space }, kind) {
    const { load, change } = placed('', () =>
      saveOne(
        kind,
        { fields: newLineKindSchema, step: newLineKind },
        { fields: lineKindChangeSchema, step: lineKindChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, name, inverseName, directed } = change(copy);
        const url = urlOf({ origin, space }, PATHS.lineKind());
        return { id, version, name, inverseName, directed, url };
      },
    });
  },
});
