import { z } from '@hono/zod-openapi';
import { pageChoiceSchema } from '@/contract';
import { documentSchema } from '../../documents/schema';
import { named, versionField } from '../../http/schemas';
import { namedRecord } from '../../shared/deletion';

export const restoredEntrySchema = named(
  'RestoredEntry',
  z.object({
    restored: z.array(namedRecord).meta({ description: 'What exists again' }),
    changed: z.array(namedRecord).meta({
      description: 'What exists, and refers to something of it again',
    }),
    stays: z
      .array(
        namedRecord.extend({
          because: z.enum(['needs', 'exists', 'practice']).meta({
            description:
              'needs: it cannot exist without what `needs` says, which is deleted itself. Restore that first, and then this entry again. exists: the same was created again since. practice: a result comes back only together with its concept, unless the user restores it in the app',
          }),
          needs: z.array(namedRecord).optional(),
        }),
      )
      .meta({ description: 'What is still in the trash' }),
    unlinked: z.array(namedRecord.extend({ missing: z.array(z.string()) })).meta({
      description:
        'What had links that cannot come back. `missing` are the ids that they led to: these are still deleted',
    }),
  }),
  {
    restored: [
      { type: 'concept', id: 'cpt_cache_aside' },
      { type: 'line', id: 'rel_01' },
    ],
    changed: [],
    stays: [
      {
        type: 'line',
        id: 'rel_02',
        because: 'needs',
        needs: [{ type: 'concept', id: 'cpt_write_through' }],
      },
    ],
    unlinked: [{ type: 'concept', id: 'cpt_cache_aside', missing: ['top_databases'] }],
  },
);
export type RestoredEntry = z.output<typeof restoredEntrySchema>;

const revision = z.int().min(0);

export const versionChoiceSchema = named(
  'VersionChoice',
  z.strictObject({
    revision: revision.meta({ description: 'Of the earlier version, from the list of versions' }),
  }),
  { revision: 398 },
);

export const restoredVersionSchema = named(
  'RestoredVersion',
  z.object({
    id: z.string().meta({ description: 'The id of the document or drawing' }),
    version: versionField,
    owner: documentSchema.shape.owner.meta({
      description: 'Whose text this is. Null for a drawing',
    }),
  }),
  {
    id: 'doc_cpt_cache_aside',
    version: '413-3f9a1c07',
    owner: { type: 'concept', id: 'cpt_cache_aside', title: 'Cache-aside' },
  },
);
export type RestoredVersion = z.output<typeof restoredVersionSchema>;

export const restoredPageSchema = named(
  'RestoredPage',
  restoredVersionSchema.extend({
    undo: pageChoiceSchema.nullable().meta({
      description:
        'Send this to the same address to take it back. It is refused when somebody has written or drawn on the page since. Null when nothing was replaced',
    }),
  }),
  {
    id: 'doc_cpt_cache_aside',
    version: '413-3f9a1c07',
    owner: { type: 'concept', id: 'cpt_cache_aside', title: 'Cache-aside' },
    undo: {
      revision: 412,
      version: '413-3f9a1c07',
      drawings: [{ id: 'drw_01', revision: 407, drawnAt: '2026-05-04T09:30:00.000Z' }],
    },
  },
);
export type RestoredPage = z.output<typeof restoredPageSchema>;

export const earlierValuesSchema = named(
  'EarlierValues',
  z.strictObject({
    revision: revision.meta({
      description:
        'Of a change in the history of the record. The fields get back what they were before it',
    }),
    fields: z.array(z.string()).min(1).max(50).meta({
      description: 'Which ones, with their names in that history. All others stay as they are now',
    }),
    overruled: z.boolean().optional().meta({
      description:
        'Only when the history has two entries with this revision: true for the edit that was overruled ("lost"), false for the change',
    }),
  }),
  { revision: 398, fields: ['title', 'topicIds'] },
);
export type EarlierValues = z.output<typeof earlierValuesSchema>;

export const restoredValuesSchema = named(
  'RestoredValues',
  z.object({
    ...namedRecord.shape,
    version: versionField,
    missing: z.array(z.string()).meta({
      description:
        'Ids that one of these fields had and that could not come back, because what they led to is deleted',
    }),
  }),
  { type: 'concept', id: 'cpt_cache_aside', version: '413-3f9a1c07', missing: [] },
);
export type RestoredValues = z.output<typeof restoredValuesSchema>;

export const newOwnerSchema = named(
  'NewOwner',
  z.object({ ...namedRecord.shape, title: z.string() }),
  { type: 'concept', id: 'cpt_01', title: 'Restored text' },
);
export type NewOwner = z.output<typeof newOwnerSchema>;
