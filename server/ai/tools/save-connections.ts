import { z } from '@hono/zod-openapi';
import { connectionChange, loadToConnect, newConnection } from '../../connections/connections';
import {
  connectionChangeSchema,
  newConnectionSchema,
  type NewConnection,
} from '../../connections/schema';
import { edit } from '../../shared/edit';
import { placed, together } from '../../shared/steps';
import { defineChange } from '../tool';
import { MOST_AT_ONCE, requireOnce, saveOne, which } from './saving';

const connection = z.strictObject({
  ...which,
  ...newConnectionSchema.partial().shape,
  ...connectionChangeSchema.shape,
});

/** What they look at is loaded once for all of them. */
const connected = (draft: NewConnection) => ({ ...newConnection(draft), load: [] });

export const saveConnectionsTool = defineChange({
  name: 'save_connections',
  title: 'Save connections',
  description: `Connects concepts, or changes connections that exist, up to ${MOST_AT_ONCE} in one step: all of them or none.

A connection is a sentence: source, kind, target, for example "Cache-aside uses Redis". It exists once for everything, and each board that shows both concepts draws it. Read it aloud to check the direction.

Without \`id\` it is a new connection from sourceId to targetId. Choose the kind that says most (get_overview lists them all): "uses", "is part of" or "leads to" explain something, "related to" hardly does. If no kind fits, use \`label\` for other words, or create a kind with save_connection_kind when it will be needed often. When the same connection exists already, that is the answer, and nothing is created twice.

With \`id\`, only the fields that you send change. The two concepts stay: delete the connection and create another one if they are wrong.`,
  effect: 'changes',
  input: z.strictObject({
    connections: z
      .array(connection)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to create or change, in one step' }),
  }),
  covers: ['POST /connections', 'PATCH /connections/{id}'],
  run({ editor }, { connections }) {
    requireOnce('connections', connections);
    const added = connections.filter(({ id }) => id === undefined);
    const ends = added.flatMap(({ sourceId, targetId }) => [sourceId, targetId]);
    const { load, change } = together(
      connections.map((given, index) =>
        placed(`connections.${index}`, () =>
          saveOne(
            given,
            { fields: newConnectionSchema, step: connected },
            { fields: connectionChangeSchema, step: connectionChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load: [
        ...load,
        ...loadToConnect(
          ends.filter((id) => id !== undefined),
          added.map(({ kindId }) => kindId),
        ),
      ],
      change: (copy) => {
        const before = new Set(copy.list('relationships').map(({ id }) => id));
        return {
          connections: change(copy).map(({ id, version, reads, kindId, directed }) => ({
            id,
            version,
            reads,
            kindId,
            directed,
            isNew: !before.has(id),
          })),
        };
      },
    });
  },
});
