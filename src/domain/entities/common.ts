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

/** Every color that can be chosen, whatever gets it: a topic, a line, a node, or words on a page. `tokens.css` says what each looks like in both themes. */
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

/** Words, blocks and cells can have these from before there was one list, or from Notion. They keep them, and nobody can choose them any more. */
export const FORMER_TEXT_COLORS = ['brown', 'yellow'] as const;
export type TextColorName = ColorName | (typeof FORMER_TEXT_COLORS)[number];

export const isTextColor = (value: unknown): value is TextColorName =>
  [...COLORS, ...FORMER_TEXT_COLORS].some((name) => name === value);

/** From just noted down, through writing about it and learning it, to known well. */
export const STATUSES = ['new', 'editing', 'learning', 'solid'] as const;
export type Status = (typeof STATUSES)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];
