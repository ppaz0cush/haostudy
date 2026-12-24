import { z } from 'zod';
import { COLLECTION_NAMES, type Attachment, type CollectionName } from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
import { currentSchemaVersion, migrateSnapshot } from './migrations';
import { getGateway, persistence } from './persistence';
import { COLLECTION_SCHEMAS, documentSchema } from './schemas';

const APP = 'haostudy';

const envelope = z.object({
  app: z.literal(APP),
  schemaVersion: z.number(),
  exportedAt: z.string(),
  collections: z.record(z.string(), z.array(z.looseObject({ id: z.string() }))),
  documents: z.array(z.looseObject({ id: z.string() })),
  attachments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      mimeType: z.string(),
      size: z.number(),
      createdAt: z.string(),
      data: z.string(),
    }),
  ),
});

/** One JSON file with everything, including files as base64 and changes that are not saved yet. */
export async function createBackup(): Promise<Blob> {
  const { collections, documents, attachments } = withUnsavedChanges(
    await getGateway().exportAll(),
  );
  const files = await Promise.all(
    attachments.map(async ({ blob, ...file }) => ({ ...file, data: await toBase64(blob) })),
  );
  const content: z.input<typeof envelope> = {
    app: APP,
    schemaVersion: currentSchemaVersion(),
    exportedAt: new Date().toISOString(),
    collections: collections as unknown as z.input<typeof envelope>['collections'],
    documents: documents as unknown as z.input<typeof envelope>['documents'],
    attachments: files,
  };
  return new Blob([JSON.stringify(content)], { type: 'application/json' });
}

/** A backup must also be complete when saving currently fails. */
function withUnsavedChanges(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  const tables: Record<string, Map<string, unknown>> = Object.fromEntries(
    Object.entries({
      ...snapshot.collections,
      documents: snapshot.documents,
      attachments: snapshot.attachments,
    }).map(([name, records]) => [name, new Map(records.map((record) => [record.id, record]))]),
  );
  for (const { table, id, value } of persistence.pending()) {
    if (value) tables[table]?.set(id, value);
    else tables[table]?.delete(id);
  }
  const { documents, attachments, ...collections } = Object.fromEntries(
    Object.entries(tables).map(([name, records]) => [name, [...records.values()]]),
  );
  return { collections, documents, attachments } as unknown as WorkspaceSnapshot;
}

/** Reads and checks a backup of this or any earlier version. Throws a readable error. */
export async function readBackup(file: Blob): Promise<WorkspaceSnapshot> {
  let content: z.output<typeof envelope>;
  try {
    content = envelope.parse(JSON.parse(await file.text()));
  } catch {
    throw new Error('This file is not a HaoStudy backup.');
  }
  if (content.schemaVersion > currentSchemaVersion()) {
    throw new Error('This backup was made by a newer version of HaoStudy.');
  }
  const attachments: Attachment[] = await Promise.all(
    content.attachments.map(async ({ data, ...entry }) => ({
      ...entry,
      blob: await fromBase64(data, entry.mimeType),
    })),
  );
  const migrated = migrateSnapshot(
    {
      collections: {
        ...Object.fromEntries(COLLECTION_NAMES.map((name) => [name, []])),
        ...content.collections,
      } as unknown as WorkspaceCollections,
      documents: content.documents as unknown as WorkspaceSnapshot['documents'],
      attachments,
    },
    content.schemaVersion,
  );
  return {
    collections: Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, check(name, migrated.collections[name])]),
    ) as unknown as WorkspaceCollections,
    documents: checkAll('documents', documentSchema, migrated.documents),
    attachments,
  };
}

const check = (name: CollectionName, records: unknown[]): unknown[] =>
  checkAll(name, COLLECTION_SCHEMAS[name] as z.ZodType, records);

function checkAll<T>(name: string, schema: z.ZodType<T>, records: unknown[]): T[] {
  return records.map((record, index) => {
    const result = schema.safeParse(record);
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    throw new Error(
      `The backup is damaged: ${name} #${index + 1}, ${issue?.path.join('.')}: ${issue?.message}`,
    );
  });
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

const fromBase64 = async (data: string, mimeType: string): Promise<Blob> =>
  new Blob([Uint8Array.from(atob(data), (character) => character.charCodeAt(0))], {
    type: mimeType,
  });
