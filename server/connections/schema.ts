import { z } from '@hono/zod-openapi';
import { COLORS, connectionPhrase, LINE_STYLES, type RelationshipType } from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found, Selection } from '../shared/selection';

const kindFields = {
  name: z.string().trim().min(1).meta({
    description: 'How it reads from the source: "Redis **uses** hash slots"',
  }),
  inverseName: z.string().trim().min(1).meta({
    description: 'How it reads from the target: "Hash slots are **used by** Redis"',
  }),
  directed: z.boolean().meta({
    description:
      'False if it says the same from both sides, like "related to". New connections of this kind take it over',
  }),
  color: z.enum(COLORS),
  line: z.enum(LINE_STYLES).meta({ description: 'How it is drawn on boards' }),
  order: z.number().meta({ description: 'The place in the list of kinds, lowest first' }),
};

export const kindSchema = named(
  'ConnectionKind',
  z.object({ id: z.string(), version: versionField, ...kindFields, ...dates }).meta({
    description:
      'What a connection says, such as "uses" or "is part of". The user can have as many as they like',
  }),
  {
    id: 'rlt_uses',
    version: '3-3f9a1c07',
    name: 'uses',
    inverseName: 'used by',
    directed: true,
    color: 'blue',
    line: 'solid',
    order: 1,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-01T09:30:00.000Z',
  },
);
export type KindAnswer = z.output<typeof kindSchema>;
export const kindPageSchema = pageOf(kindSchema);

export const newKindSchema = named(
  'NewConnectionKind',
  z
    .strictObject({
      ...kindFields,
      inverseName: kindFields.inverseName.optional().meta({
        description: 'How it reads from the target. The same as the name if you leave it out',
      }),
    })
    .partial({ directed: true, color: true, line: true, order: true }),
  { name: 'replaces', inverseName: 'replaced by', directed: true },
);
export type NewKind = z.output<typeof newKindSchema>;

export const kindChangeSchema = named(
  'ConnectionKindChange',
  z.strictObject(kindFields).partial().meta({ description: 'Only what is sent changes' }),
  { color: 'green' },
);
export type KindChange = z.output<typeof kindChangeSchema>;

export const toKind = ({ version, value }: Found<'relationshipTypes'>): KindAnswer => {
  const { id, name, inverseName, directed, color, line, order, createdAt, updatedAt } = value;
  return {
    id,
    version,
    name,
    inverseName,
    directed,
    color,
    line,
    order,
    createdAt,
    updatedAt,
  } satisfies Complete<'relationshipTypes'>;
};

const end = z.object({ id: z.string(), title: z.string() });
const connectionFields = {
  kindId: z.string().meta({ description: 'What the connection says, see GET /connection-kinds' }),
  directed: z.boolean().meta({
    description: 'Whether it matters which concept is the source',
  }),
  label: z.string().trim().meta({
    description:
      'Other words for this one connection instead of the name of its kind; usually empty',
  }),
};

export const connectionSchema = named(
  'Connection',
  z
    .object({
      id: z.string(),
      version: versionField,
      reads: z.string().meta({ description: 'The connection as a sentence' }),
      source: end,
      target: end,
      ...connectionFields,
      ...dates,
    })
    .meta({
      description:
        'Says how two concepts belong together. It exists once for the whole workspace, and every board that shows both concepts draws it',
    }),
  {
    id: 'rel_01',
    version: '412-3f9a1c07',
    reads: 'Cache-aside uses Redis',
    source: { id: 'cpt_cache_aside', title: 'Cache-aside' },
    target: { id: 'cpt_redis', title: 'Redis' },
    kindId: 'rlt_uses',
    directed: true,
    label: '',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-01T09:30:00.000Z',
  },
);
export type ConnectionAnswer = z.output<typeof connectionSchema>;
export const connectionPageSchema = pageOf(connectionSchema);

export const newConnectionSchema = named(
  'NewConnection',
  z.strictObject({
    sourceId: z
      .string()
      .meta({ description: 'The id of the concept that the sentence begins with' }),
    targetId: z.string().meta({ description: 'The id of the concept that it ends with' }),
    kindId: connectionFields.kindId.optional().meta({
      description: 'See GET /connection-kinds. "related to" if you leave it out',
    }),
    directed: connectionFields.directed.optional().meta({
      description: 'As the kind says if you leave it out',
    }),
    label: connectionFields.label.optional(),
  }),
  { sourceId: 'cpt_cache_aside', targetId: 'cpt_redis', kindId: 'rlt_uses' },
);
export type NewConnection = z.output<typeof newConnectionSchema>;

export const connectionChangeSchema = named(
  'ConnectionChange',
  z
    .strictObject({
      ...connectionFields,
      reverse: z.literal(true).meta({ description: 'Exchanges source and target' }),
    })
    .partial()
    .meta({
      description:
        'Only what is sent changes. The two concepts cannot change: delete the connection and create another one',
    }),
  { kindId: 'rlt_part_of' },
);
export type ConnectionChange = z.output<typeof connectionChangeSchema>;

/** Only the titles, so that reading a connection does not load two complete concepts. */
export const TITLES: Selection['also'] = {
  source: `(SELECT title FROM concepts WHERE workspace_id = t.workspace_id AND id = t.source_id)`,
  target: `(SELECT title FROM concepts WHERE workspace_id = t.workspace_id AND id = t.target_id)`,
};

export function toConnection(
  { version, value, also }: Found<'relationships'>,
  kinds: readonly RelationshipType[],
): ConnectionAnswer {
  const { id, sourceId, targetId, typeId, directed, label, createdAt, updatedAt } = value;
  const source = { id: sourceId, title: also.source ?? '' };
  const target = { id: targetId, title: also.target ?? '' };
  const kind = kinds.find((type) => type.id === typeId);
  return {
    id,
    version,
    reads: `${source.title} ${connectionPhrase(value, kind, true)} ${target.title}`,
    source,
    target,
    kindId: typeId,
    directed,
    label,
    createdAt,
    updatedAt,
  } satisfies Complete<'relationships', 'sourceId' | 'targetId' | 'typeId'>;
}
