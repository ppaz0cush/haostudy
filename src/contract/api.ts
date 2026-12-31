import { z } from 'zod';
import { COLLECTION_NAMES, type Id, type IsoDateTime } from '@/domain';
import type { TableName } from './stored';
import type { WireRecord } from './wire';

/** What the app and the server say to each other. The server also makes the OpenAPI document from it. */
export const API_PATH = '/api/v1';

/** Names the version of the data format (`currentSchemaVersion`) that the app was built for. */
export const DATA_VERSION_HEADER = 'X-HaoStudy-Data-Version';

/** The half of a session that the page keeps, see `sendSession` in server/auth/access.ts. */
export const SESSION_HEADER = 'X-HaoStudy-Session';

export const TABLE_NAMES = [
  ...COLLECTION_NAMES,
  'documents',
  'drawings',
  'attachments',
] as const satisfies readonly TableName[];

export const ERROR_CODES = [
  /** The request does not have the form that is documented. */
  'bad_request',
  'signed_out',
  'wrong_password',
  /** There is no password yet. */
  'setup_required',
  'forbidden',
  'not_found',
  /** The server has something newer. The details say what. */
  'behind',
  /** All data was replaced, and the request is about the data from before. */
  'workspace_replaced',
  /** The record is no longer the version that the caller wanted to change. */
  'changed_meanwhile',
  /** This change is only possible for a caller who names the version that it has read. */
  'version_required',
  /** Text would be replaced by Markdown although it has formatting that Markdown cannot express. */
  'loses_formatting',
  /** The app was built for another version of the data format and has to be reloaded. */
  'outdated_app',
  /** Some records are not valid. The details name them, and nothing was stored. */
  'refused',
  /** A record refers to something that does not exist, or breaks another rule of the database. */
  'inconsistent',
  /** Another page of Render has this link. */
  'link_taken',
  'too_large',
  'too_many_attempts',
  /** What the hosting plan allows per day is used up. */
  'quota',
  /** What the hosting plan allows to store is used up. */
  'storage_full',
  /** Trying again later may help. */
  'unavailable',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const errorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES).meta({
      description:
        'For programs. "changed_meanwhile": read again, then repeat your change with what is there now. "version_required": read the text and send its version as If-Match. "loses_formatting": Markdown cannot express what is there, so change single blocks. "quota": what the hosting plan allows per day is used up, so try again after midnight UTC. "unavailable": try again later. All others: the message says what is wrong with the request',
    }),
    message: z.string().meta({ description: 'For people and AI agents' }),
    details: z.unknown().optional().meta({ description: 'What exactly it is about' }),
    requestId: z.string().optional().meta({ description: 'Finds the request in the logs' }),
  }),
});
export type ErrorBody = z.infer<typeof errorSchema>;

/** A state of a workspace: the number of its latest batch, and the id of that batch. */
export const positionSchema = z.object({
  revision: z.int().min(0),
  head: z.string().min(1),
});
export type Position = z.infer<typeof positionSchema>;

/** One record as it is to be stored; null deletes it. */
export interface RecordChange {
  table: TableName;
  id: Id;
  value: WireRecord | null;
  /**
   * The same for everything that one deletion has changed, such as a concept with its connections. It becomes one
   * entry of the trash. Without it, everything that a batch deletes belongs together.
   */
  step?: string | undefined;
  /** What this replaces must stay in the history: the user has decided to replace it, or a program does. */
  keepsVersion?: boolean | undefined;
  /** How a deleted record was at last, if the server has never seen it like that. The trash gets it. */
  last?: WireRecord | undefined;
}

const recordChange = z.object({
  table: z.enum(TABLE_NAMES),
  id: z.string().min(1).max(200),
  value: z.record(z.string(), z.unknown()).nullable(),
  step: z.string().min(1).max(64).optional().meta({
    description:
      'The same for everything that was changed by one deletion: one entry of the trash. By default, everything that a batch deletes',
  }),
  keepsVersion: z.boolean().optional().meta({
    description: 'Keep the text or drawing that this replaces as a version, whatever its age',
  }),
  last: z.record(z.string(), z.unknown()).optional().meta({
    description:
      'For a deletion: how the record was at last, if that was never saved. Then this goes into the trash',
  }),
});

export const saveRequestSchema = z.object({
  since: positionSchema.meta({ description: 'What the client knows already' }),
  batch: z.string().min(8).max(64).meta({
    description:
      'A new id for every batch, by which clients recognize their own work. The same again if there was no answer',
  }),
  changes: z.array(recordChange).max(10_000),
  lost: z
    .array(recordChange)
    .max(1000)
    .default([])
    .meta({ description: 'Edits that somebody else has overruled. They are only noted' }),
  late: z
    .boolean()
    .default(false)
    .meta({ description: 'Also save when the workspace was replaced since the changes were made' }),
});
export type SaveRequest = Omit<z.infer<typeof saveRequestSchema>, 'changes' | 'lost'> & {
  changes: RecordChange[];
  lost: RecordChange[];
};

/** Something that was changed, and in which batch. */
export interface DeltaChange {
  table: TableName;
  id: Id;
  batch: string;
  /** Null when it was deleted. Missing for documents, drawings and files, which are loaded on demand. */
  value?: WireRecord | null;
}

/** Everything that happened after a position, up to another one. */
export interface Delta extends Position {
  changes: DeltaChange[];
}

/** The server cannot say what has changed. Everything has to be loaded again. */
export interface StartOver {
  reload: true;
}

export interface RefusedRecord {
  table: TableName;
  id: Id;
  reason: string;
}

export interface RecordPage {
  records: WireRecord[];
  /** Pass it as `after` for the next page. */
  next: Id | null;
}

export interface FoundRecord {
  table: TableName;
  id: Id;
  /** The batch that wrote or deleted it last, if that is still known. */
  batch: string | null;
  value: WireRecord | null;
}

export interface WorkspaceSize {
  concepts: number;
  questions: number;
  boards: number;
}

/** An earlier state of all data. */
export interface KeptWorkspace {
  id: string;
  at: IsoDateTime;
  counts: WorkspaceSize;
  /** Names where the data came from; null when it began here. */
  source: string | null;
}

export interface WorkspaceInfo extends Position {
  id: string;
  createdAt: IsoDateTime;
  source: string | null;
  /** Latest first. */
  kept: KeptWorkspace[];
}

export const importRequestSchema = z.object({
  table: z.enum(TABLE_NAMES),
  part: z.enum(['records', 'lists']).meta({
    description:
      'First the records of all tables, then their lists of ids once more: topics and concepts refer to each other',
  }),
  records: z.array(z.record(z.string(), z.unknown())).max(5000),
});

export const newWorkspaceSchema = z.object({
  source: z.string().max(200).nullable().default(null).meta({
    description: 'Names where the data comes from, to notice when it is imported twice',
  }),
  content: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable()
    .default(null)
    .meta({
      description:
        'A checksum of everything that will be imported. With the same source and checksum as before, an import that was interrupted goes on: the answer is the workspace that it has begun to fill',
    }),
});

export const activateRequestSchema = z.object({
  counts: z.partialRecord(z.enum(TABLE_NAMES), z.int().min(0)).meta({
    description: 'How many records each table must have. Nothing is switched when one differs',
  }),
});

/** One that is larger would keep all others from being stored, because they are sent together. */
export const isSettingSmall = (value: unknown): boolean => JSON.stringify(value).length <= 10_000;

/** What the user has chosen, for example `preferences.theme`. The server does not know what the names mean. */
export const settingsSchema = z.record(
  z.string().regex(/^[a-z][\w.-]{0,79}$/i),
  z.unknown().refine(isSettingSmall, 'A setting is small'),
);
export type Settings = z.infer<typeof settingsSchema>;

const bytes = z.int().min(0);
export const storageUseSchema = z.object({
  database: z.object({
    used: bytes,
    limit: bytes
      .nullable()
      .meta({ description: 'Null when there is none, as on your own computer' }),
  }),
  files: z.object({ used: bytes, limit: bytes, count: z.int().min(0) }),
});
export type StorageUse = z.infer<typeof storageUseSchema>;
