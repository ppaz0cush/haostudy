import type { Id } from '@/domain';
import type { Position } from './api';
import type { ContentTable } from './stored';

/** What one stored text or drawing leads to, each of it once. Nobody has looked whether it exists. */
export interface Lead {
  table: ContentTable;
  id: Id;
  conceptIds: Id[];
  /** What a text shows. */
  drawingIds: Id[];
  /** Of a drawing, as in `DrawingContent`. Null for a text. */
  format: string | null;
}

/** The position is the one up to which this is true. */
export interface Leads extends Position {
  /** Whatever is not in here leads nowhere. Otherwise, it is as it was. */
  isAll: boolean;
  leads: Lead[];
}

/** A text or drawing that leads to a concept, to ask where exactly. */
export interface PlaceToLookAt {
  table: ContentTable;
  id: Id;
  conceptId: Id;
}
