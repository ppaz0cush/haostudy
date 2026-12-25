export type Id = string;

/** UTC timestamp in ISO 8601 format. Sorts correctly as a plain string. */
export type IsoDateTime = string;

export interface Timestamps {
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** For records whose dates the user can correct. */
export interface EditableTimestamps extends Timestamps {
  /**
   * When the dates were last set by hand; null when never. `updatedAt` may lie in the past then,
   * so saving needs this to tell which of two versions is newer.
   */
  datesSetAt: IsoDateTime | null;
}

/** What an ordinary edit cannot change. */
export type ManagedFields = 'id' | keyof EditableTimestamps;

export interface Archivable {
  archivedAt: IsoDateTime | null;
}

/** Palette names. The design system maps each name to theme-aware colors. */
export const COLORS = [
  'gray',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'indigo',
  'purple',
  'pink',
] as const;
export type ColorName = (typeof COLORS)[number];

/** From just noted down, through writing about it and learning it, to known well. */
export const STATUSES = ['new', 'editing', 'learning', 'solid'] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];
