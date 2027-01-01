import { z } from '@hono/zod-openapi';
import { COLORS, connectionPhrase, LINE_STYLES, type RelationshipType } from '@/domain';
import { dates, listOf, named, pageOf, pageQuery, versionField } from '../http/schemas';
import type { Complete, Found, Selection } from '../shared/selection';

/*
 * Lines and their kinds can only be read here, because only the user makes them: docs/decisions/0017-only-the-user-draws.md. The records call them relationships.
 */

export const lineKindSchema = named(
  'LineKind',
  z
    .object({
      id: z.string(),
      version: versionField,
      name: z.string().meta({
        description: 'How it reads from the source: "Redis **uses** hash slots"',
      }),
      inverseName: z.string().meta({
        description: 'How it reads from the target: "Hash slots are **used by** Redis"',
      }),
      directed: z.boolean().meta({
        description: 'False if it says the same from both sides, like "related to"',
      }),
      color: z.enum(COLORS),
      line: z.enum(LINE_STYLES).meta({ description: 'How it is drawn' }),
      order: z.number().meta({ description: 'The place in the list of kinds, lowest first' }),
      ...dates,
    })
    .meta({
      description: 'What a line says, such as "uses" or "is part of". Only the user makes them',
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
export type LineKindAnswer = z.output<typeof lineKindSchema>;
/** The kinds are the same in Tech and Life, so whoever looks at one learns where it is used. */
export const lineKindDetailSchema = lineKindSchema.extend({
  lineCounts: z.object({ tech: z.int(), life: z.int() }).meta({
    description:
      'How many lines of this kind there are in each workspace. Both have the same kinds',
    example: { tech: 24, life: 3 },
  }),
});
export type LineKindDetail = z.output<typeof lineKindDetailSchema>;
export const lineKindPageSchema = pageOf(lineKindSchema);

export const toLineKind = ({ version, value }: Found<'relationshipTypes'>): LineKindAnswer => {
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

export const lineSchema = named(
  'Line',
  z
    .object({
      id: z.string(),
      version: versionField,
      reads: z.string().meta({ description: 'The line as a sentence' }),
      source: end,
      target: end,
      kindId: z.string().meta({ description: 'What the line says, see GET /line-kinds' }),
      directed: z.boolean().meta({
        description: 'Whether it matters which concept is the source',
      }),
      label: z.string().meta({
        description: 'Words of the user instead of the name of its kind; usually empty',
      }),
      note: z.string().meta({
        description: 'What the user has noted on it, as Markdown; usually empty',
      }),
      ...dates,
    })
    .meta({
      description:
        'How two concepts relate. It exists once, and every knowledge graph that has both concepts shows it',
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
    note: 'With a TTL',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-01T09:30:00.000Z',
  },
);
export type LineAnswer = z.output<typeof lineSchema>;
export const linePageSchema = pageOf(lineSchema);

export const lineQuery = z.strictObject({
  conceptIds: listOf(z.string(), 'Only lines that begin or end at one of these concepts'),
  kindIds: listOf(z.string(), 'Ids of kinds of line'),
  ...pageQuery,
});
export type LineFilter = z.output<typeof lineQuery>;

const titleOf = (id: string): string =>
  `(SELECT title FROM concepts c WHERE c.workspace_id = t.workspace_id AND c.id = ${id})`;
/** The names of both concepts, because loading these would take longer. */
export const ENDS: Selection['also'] = {
  source: titleOf('t.source_id'),
  target: titleOf('t.target_id'),
};

export function toLine(
  { version, value, also }: Found<'relationships'>,
  kinds: readonly RelationshipType[],
): LineAnswer {
  const { id, sourceId, targetId, typeId, directed, label, note, createdAt, updatedAt } = value;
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
    note,
    createdAt,
    updatedAt,
  } satisfies Complete<'relationships', 'sourceId' | 'targetId' | 'typeId'>;
}
