import { z } from '@hono/zod-openapi';
import { RATINGS } from '@/domain';
import { named, pageOf, pageQuery, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const rating = z.enum(RATINGS).meta({
  description:
    'How well the user knew it without looking: no, partly, or good. He decides it, and nobody else',
});

export const resultSchema = named(
  'PracticeResult',
  z
    .object({
      id: z.string(),
      version: versionField,
      conceptId: z.string(),
      practicedAt: z.iso.datetime(),
      rating,
      previousRating: rating.nullable().meta({ description: 'What the last result was before' }),
    })
    .meta({
      description:
        'One time that the user has practiced a concept. The last one counts: the concept says it as `result`',
    }),
  {
    id: 'res_01',
    version: '412-3f9a1c07',
    conceptId: 'cpt_rebalancing',
    practicedAt: '2026-12-20T17:05:12.000Z',
    rating: 'partly',
    previousRating: 'no',
  },
);
export type ResultAnswer = z.output<typeof resultSchema>;
export const resultPageSchema = pageOf(resultSchema);

export const resultQuery = z.strictObject(pageQuery);

const practicedAt = z.iso.datetime({ offset: true });

export const newResultSchema = named(
  'NewPracticeResult',
  z.strictObject({
    rating,
    practicedAt: practicedAt.optional().meta({
      description:
        'Only if he has practiced it earlier than now. It has to be later than his last result',
    }),
  }),
  { rating: 'partly' },
);
export type NewResult = z.output<typeof newResultSchema>;

export const resultChangeSchema = named(
  'PracticeResultChange',
  z
    .strictObject({
      rating,
      practicedAt: practicedAt.meta({
        description:
          'When he has really practiced it: later than the result before, and not in the future',
      }),
    })
    .partial()
    .meta({ description: 'Only what is sent changes' }),
  { rating: 'good' },
);
export type ResultChange = z.output<typeof resultChangeSchema>;

export const toResult = ({ version, value }: Found<'practiceResults'>): ResultAnswer =>
  ({
    id: value.id,
    version,
    conceptId: value.conceptId,
    practicedAt: value.practicedAt,
    rating: value.rating,
    previousRating: value.previousRating,
  }) satisfies Complete<'practiceResults', 'createdAt' | 'updatedAt'>;
