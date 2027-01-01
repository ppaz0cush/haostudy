import { z } from '@hono/zod-openapi';
import { COLORS, connectionPhrase, LINE_STYLES, type RelationshipType } from '@/domain';
import { dates, listOf, named, pageOf, pageQuery, versionField } from '../http/schemas';
import type { Complete, Found, Selection } from '../shared/selection';

/* The records call lines relationships, and their kinds relationship types. */

const kindContent = {
  name: z.string().trim().min(1).meta({
    description: 'How it reads from the source: "Redis **uses** hash slots"',
  }),
  inverseName: z.string().trim().min(1).meta({
    description: 'How it reads from the target: "Hash slots are **used by** Redis"',
  }),
  directed: z.boolean().meta({
    description:
      'False if it says the same from both sides, like "related to". New lines of this kind take it over',
  }),
  color: z.enum(COLORS).meta({ description: 'Of its lines in graphs' }),
  line: z.enum(LINE_STYLES).meta({ description: 'How it is drawn' }),
  order: z.number().meta({
    description: 'The place in the list of kinds, lowest first. Can be a decimal',
  }),
};

export const lineKindSchema = named(
  'LineKind',
  z.object({ id: z.string(), version: versionField, ...kindContent, ...dates }).meta({
    description:
      'What a line says, such as "uses" or "is part of". Tech and Life have the same kinds, so a change counts in both',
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

export const newLineKindSchema = named(
  'NewLineKind',
  z
    .strictObject({
      ...kindContent,
      inverseName: kindContent.inverseName.meta({
        description: 'How it reads from the target. The same as the name if you leave it out',
      }),
    })
    .partial()
    .extend({ name: kindContent.name }),
  { name: 'replaces', inverseName: 'replaced by' },
);
export type NewLineKind = z.output<typeof newLineKindSchema>;

export const lineKindChangeSchema = named(
  'LineKindChange',
  z.strictObject(kindContent).partial().meta({ description: 'Only what is sent changes' }),
  { color: 'green' },
);
export type LineKindChange = z.output<typeof lineKindChangeSchema>;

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

const lineContent = {
  directed: z.boolean().meta({
    description: 'Whether it matters which concept is the source. Usually as its kind says',
  }),
  label: z.string().trim().meta({
    description:
      'Words for this one line instead of the name of its kind, such as "stores its offsets in"; usually empty',
  }),
  note: z.string().meta({
    description:
      'What the user wants to remember about it, as Markdown in the form of every note. Every graph that shows the line has it; usually empty',
  }),
};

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
      ...lineContent,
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

const kindId = z.string().min(1);

export const newLineSchema = named(
  'NewLine',
  z
    .strictObject({
      sourceId: z.string().meta({
        description:
          'The id of the concept with which the sentence begins: "Cache-aside" uses Redis',
      }),
      targetId: z.string().meta({
        description: 'The id of the concept with which it ends: Cache-aside uses "Redis"',
      }),
      kindId: kindId.meta({
        description:
          'What the line says, by the id or the name of its kind, such as "uses": see GET /line-kinds. "related to" if you leave it out. A question "asks about" a concept',
      }),
      ...lineContent,
    })
    .partial({ kindId: true, directed: true, label: true, note: true }),
  { sourceId: 'cpt_cache_aside', targetId: 'cpt_redis', kindId: 'uses' },
);
export type NewLine = z.output<typeof newLineSchema>;

export const lineChangeSchema = named(
  'LineChange',
  z
    .strictObject({
      kindId: kindId.meta({
        description:
          'Another kind, by its id or its name. It brings its direction along. Words of its own (`label`) stay, and an empty `label` takes them away',
      }),
      ...lineContent,
      reverse: z.boolean().meta({
        description: 'true: turns it around, so that the source becomes the target',
      }),
    })
    .partial()
    .meta({
      description:
        'Only what is sent changes. The two concepts stay: for another one, delete the line and make a new one',
    }),
  { reverse: true },
);
export type LineChange = z.output<typeof lineChangeSchema>;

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
