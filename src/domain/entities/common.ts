export type Id = string;

/** UTC timestamp in ISO 8601 format. Sorts correctly as a plain string. */
export type IsoDateTime = string;

export interface Timestamps {
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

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

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];
