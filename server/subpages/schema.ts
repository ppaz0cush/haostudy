import { z } from '@hono/zod-openapi';
import { SUBPAGE_SCOPES } from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'Short, such as "Java"' }),
  parentId: z.string().nullable().meta({
    description:
      'The subpage that it is in, which cannot be in one itself and has to be of the same kind. Null: directly in the main page',
  }),
  order: z.number().meta({
    description: 'The place among those with the same parent, lowest first. Can be a decimal',
  }),
};

const of = z.enum(SUBPAGE_SCOPES).meta({
  description: 'What it lists, and so which main page it is in: Knowledge, Questions or Boards',
});

export const subpageSchema = named(
  'Subpage',
  z.object({ id: z.string(), version: versionField, of, ...content, ...dates }).meta({
    description:
      'A page that the user has made in Knowledge, Questions or Boards, for what was put on it by hand. The app calls it a page',
  }),
  {
    id: 'sub_java',
    version: '412-3f9a1c07',
    of: 'concepts',
    name: 'Java',
    parentId: null,
    order: 0,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type SubpageAnswer = z.output<typeof subpageSchema>;

export const subpagePageSchema = pageOf(subpageSchema);

export const newSubpageSchema = named(
  'NewSubpage',
  z.strictObject(content).partial().extend({ name: content.name, of }),
  { name: 'Concurrency', of: 'concepts', parentId: 'sub_java' },
);
export type NewSubpage = z.output<typeof newSubpageSchema>;

export const subpageChangeSchema = named(
  'SubpageChange',
  z.strictObject(content).partial().meta({ description: 'Only what is sent changes' }),
  { name: 'Java' },
);
export type SubpageChange = z.output<typeof subpageChangeSchema>;

export const toSubpage = ({ version, value }: Found<'subpages'>): SubpageAnswer => {
  const { id, scope, name, parentId, order, createdAt, updatedAt } = value;
  return {
    id,
    version,
    of: scope,
    name,
    parentId,
    order,
    createdAt,
    updatedAt,
  } satisfies Complete<'subpages', 'scope'>;
};
