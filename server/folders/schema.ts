import { z } from '@hono/zod-openapi';
import type { TableView } from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'Short, such as "Kafka"' }),
  parentId: z.string().nullable().meta({
    description: 'The folder that it is in. Null: on the first level',
  }),
  order: z.number().meta({
    description: 'Its place among the folders beside it, lowest first. Can be a decimal',
  }),
};

export const folderSchema = named(
  'Folder',
  z
    .object({
      id: z.string(),
      version: versionField,
      ...content,
      tableViews: z.array(z.object({ id: z.string(), name: z.string() })).meta({
        description: 'The table views in it, as tabs from left to right',
      }),
      ...dates,
    })
    .meta({
      description:
        'An item on the left side of the app. It has table views and other folders in it, and no concepts: those belong to no folder, and a table view finds them by its filter',
    }),
  {
    id: 'fol_kafka',
    version: '412-3f9a1c07',
    name: 'Kafka',
    parentId: null,
    order: 2,
    tableViews: [{ id: 'tbv_weak', name: 'Kafka weak' }],
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type FolderAnswer = z.output<typeof folderSchema>;
export const folderPageSchema = pageOf(folderSchema);

export const newFolderSchema = named(
  'NewFolder',
  z.strictObject(content).partial().extend({ name: content.name }),
  { name: 'Kafka' },
);
export type NewFolder = z.output<typeof newFolderSchema>;

export const folderChangeSchema = named(
  'FolderChange',
  z.strictObject(content).partial().meta({ description: 'Only what is sent changes' }),
  { parentId: 'fol_kafka' },
);
export type FolderChange = z.output<typeof folderChangeSchema>;

/** `tableViews` are those of this folder, in the order of their tabs. */
export const toFolder = (
  { version, value }: Found<'folders'>,
  tableViews: readonly TableView[],
): FolderAnswer =>
  ({
    id: value.id,
    version,
    name: value.name,
    parentId: value.parentId,
    order: value.order,
    tableViews: tableViews.map(({ id, name }) => ({ id, name })),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }) satisfies Complete<'folders'>;
