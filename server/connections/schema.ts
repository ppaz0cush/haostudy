import { z } from '@hono/zod-openapi';
import { COLORS, connectionPhrase, LINE_STYLES, type RelationshipType } from '@/domain';
import { dates, listOf, named, pageOf, pageQuery, versionField } from '../http/schemas';
import { conceptRefSchema, parseConceptRef, selectConceptRef } from '../shared/concept-ref';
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
  color: z.enum(COLORS).meta({ description: 'The color of the lines on boards' }),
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

export const connectionSchema = named(
  'Connection',
  z
    .object({
      id: z.string(),
      version: versionField,
      reads: z.string().meta({ description: 'The connection as a sentence' }),
      source: conceptRefSchema,
      target: conceptRefSchema,
      kindId: z.string().meta({
        description: 'What the connection says, see GET /connection-kinds',
      }),
      directed: z.boolean().meta({
        description: 'Whether it matters which concept is the source',
      }),
      label: z.string().meta({
        description:
          'Other words for this one connection instead of the name of its kind; usually empty',
      }),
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
    source: { id: 'cpt_cache_aside', title: 'Cache-aside', archivedAt: null },
    target: { id: 'cpt_redis', title: 'Redis', archivedAt: null },
    kindId: 'rlt_uses',
    directed: true,
    label: '',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-01T09:30:00.000Z',
  },
);
export type ConnectionAnswer = z.output<typeof connectionSchema>;
export const connectionPageSchema = pageOf(connectionSchema);

export const connectionQuery = z.strictObject({
  conceptIds: listOf(z.string(), 'Only connections that begin or end at one of these concepts'),
  kindIds: listOf(z.string(), 'Ids of kinds of connection'),
  ...pageQuery,
});
export type ConnectionFilter = z.output<typeof connectionQuery>;

export const ENDS: Selection['also'] = {
  source: selectConceptRef('t.source_id'),
  target: selectConceptRef('t.target_id'),
};

export function toConnection(
  { version, value, also }: Found<'relationships'>,
  kinds: readonly RelationshipType[],
): ConnectionAnswer {
  const { id, sourceId, targetId, typeId, directed, label, createdAt, updatedAt } = value;
  const source = parseConceptRef(sourceId, also.source);
  const target = parseConceptRef(targetId, also.target);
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
    // `note` is only in Tech and Life, and package E tells programs about it (docs/redesign/design.md).
  } satisfies Complete<'relationships', 'sourceId' | 'targetId' | 'typeId' | 'note'>;
}
