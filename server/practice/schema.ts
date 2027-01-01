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
      rating: rating.nullable(),
      previousRating: rating.nullable().meta({ description: 'What the last result was before' }),
    })
    .meta({
      description:
        'One time that the user has practiced a concept. All of them stay, and the concept has the last one as `lastResult`',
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

export const newResultSchema = named('NewPracticeResult', z.strictObject({ rating }), {
  rating: 'partly',
});

export const toResult = ({ version, value }: Found<'practiceResults'>): ResultAnswer =>
  ({
    id: value.id,
    version,
    conceptId: value.conceptId,
    practicedAt: value.practicedAt,
    rating: value.rating,
    previousRating: value.previousRating,
  }) satisfies Complete<
    'practiceResults',
    'documentId' | 'seconds' | 'createdAt' | 'updatedAt'
  >;
