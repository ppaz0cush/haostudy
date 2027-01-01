import { z } from 'zod';
import type { Id, IsoDateTime } from '@/domain';
import type { ContentTable, TableName } from './stored';
import type { WireRecord } from './wire';

/** A state of a text or drawing, without its content. */
export interface ContentVersion {
  /** The batch that wrote it. Names the version. */
  revision: number;
  writtenAt: IsoDateTime;
  /** Who wrote it, for example "Chrome on Windows" or "key: Copilot". */
  writtenBy: string;
  /** Of everything that is stored about it, in characters. */
  size: number;
}

export interface ContentVersions {
  /** Null when it does not exist any more. */
  current: ContentVersion | null;
  /** Latest first. */
  earlier: ContentVersion[];
}

/** How a drawing was when an earlier text was on its page. */
export interface DrawingThen {
  id: Id;
  /** The version that it was. Null when it is still like that, or is not stored any more. */
  revision: number | null;
  /** When that was drawn. Null when the drawing is not stored any more. */
  writtenAt: IsoDateTime | null;
  /** False when what it was at that time is not kept: then this is the nearest one that is. */
  isExact: boolean;
}

/** What a page goes back to. */
export const pageChoiceSchema = z
  .strictObject({
    revision: z.int().min(0).optional().meta({
      description: 'Of the earlier text, from the list of versions. Without it, the text stays',
    }),
    version: z.string().optional().meta({
      description:
        'The `version` that the text must still have, otherwise nothing happens. The same as the header If-Match',
    }),
    drawings: z
      .array(
        z.strictObject({
          id: z.string(),
          revision: z.int().min(0),
          drawnAt: z.string().meta({
            description: 'When it must have been drawn last, otherwise nothing happens',
          }),
        }),
      )
      .max(1_000)
      .optional()
      .meta({
        description:
          'These drawings get these versions, and no others. Without it, all that are in the earlier text get back what they were at that time',
      }),
  })
  .refine(({ revision, drawings }) => revision !== undefined || drawings !== undefined, {
    message: 'revision: is needed, unless only drawings are to go back',
  });
export type PageChoice = z.infer<typeof pageChoiceSchema>;

/** A record from the history. It is still in the data format of its time (`migrateRecord`). */
export interface PastRecord {
  value: WireRecord;
  dataVersion: number;
}

/** How a record was before somebody changed it, or an edit that a later one has overruled (`lost`). */
export interface EarlierState extends PastRecord {
  revision: number;
  kind: 'update' | 'delete' | 'lost';
  /** When it was changed, or when it was found out that the edit was overruled. */
  at: IsoDateTime;
  /** Who has changed it, or whose edit was overruled. */
  actor: string;
}

export interface RecordHistory {
  /** Latest first. */
  states: EarlierState[];
  /** Pass it as `before` to go on; null when there is nothing earlier. */
  next: number | null;
}

type Counts = Partial<Record<TableName, number>>;

export interface TrashItem {
  table: TableName;
  id: Id;
  /** The title, the name, or for a connection the concepts at its ends. */
  name: string;
  /** It exists again, but not everything that was deleted with it. */
  isBack: boolean;
}

/** Everything that was deleted in one step. */
export interface TrashEntry {
  step: string;
  at: IsoDateTime;
  actor: string;
  /** What the user has deleted: only the first few of many. */
  items: TrashItem[];
  itemCount: number;
  /** Everything that is still deleted, with what belonged to the items. */
  deleted: Counts;
  /** Records that referred to it and do not any more, or belonged to a deleted kind. */
  changed: Counts;
  /** How many texts come back with it. */
  texts: number;
}

export interface TrashPage {
  /** Pass it as `until` when emptying the trash, so that nothing is deleted that the user has not seen. */
  revision: number;
  /** Latest first. */
  entries: TrashEntry[];
  /** How many there are altogether. */
  total: number;
  /** Pass it as `after` for the next page. */
  next: string | null;
}

/** A record that one deletion has deleted or changed, as it was before. */
export interface TrashedRecord extends PastRecord {
  table: TableName;
  id: Id;
  kind: 'delete' | 'update';
}

/** A text or drawing that belongs to nothing, neither to something that exists nor to something in the trash. */
export interface OwnerlessContent {
  table: ContentTable;
  id: Id;
  writtenAt: IsoDateTime;
  writtenBy: string;
  size: number;
  /** How its text begins. */
  excerpt: string;
}

export interface OwnerlessList {
  /** Latest first, and not all if there are very many. */
  items: OwnerlessContent[];
  total: number;
}

export const purgeRequestSchema = z.object({
  until: z.int().min(0).meta({ description: 'The `revision` of the trash that the user has seen' }),
  step: z.string().optional().meta({ description: 'Only this entry' }),
  content: z
    .object({ table: z.enum(['documents', 'drawings']), id: z.string() })
    .optional()
    .meta({ description: 'Only this text or drawing, which belongs to nothing' }),
  keep: z.array(z.string()).max(20_000).default([]).meta({
    description: 'Ids of texts and drawings that somebody still needs, for example unsaved work',
  }),
});
export type PurgeRequest = z.infer<typeof purgeRequestSchema>;
