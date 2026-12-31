import { z } from '@hono/zod-openapi';
import { kindChange, newKind } from '../../connections/kinds';
import { kindChangeSchema, newKindSchema } from '../../connections/schema';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

export const saveConnectionKindTool = defineChange({
  name: 'save_connection_kind',
  title: 'Save a kind of connection',
  description:
    'Creates a kind of connection, or changes one that exists: with `id`, only the fields that you send, and all connections of this kind then read differently. A kind is what a connection says, such as "uses" (from the other side: "used by"). Look at the existing ones first (get_overview): the user has to know them all, so only add one that says something new and will be needed often. The user chooses from them when he connects two concepts, and can write other words on a single connection himself. The main workspace and Draft share the kinds, so this changes both. The Wiki has none.',
  effect: 'changes',
  input: z.strictObject({ ...which, ...kindChangeSchema.shape }),
  about: 'relationshipTypes',
  covers: ['POST /connection-kinds', 'PATCH /connection-kinds/{id}'],
  run({ editor, origin, space }, kind) {
    const { load, change } = placed('', () =>
      saveOne(
        kind,
        { fields: newKindSchema, step: newKind },
        { fields: kindChangeSchema, step: kindChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, name } = change(copy);
        return { id, version, name, url: urlOf({ origin, space }, PATHS.kind(id)) };
      },
    });
  },
});
