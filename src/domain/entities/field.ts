import type { Id, Timestamps } from './common';

/** What the values of a field are. */
export const FIELD_HOLDS = ['choices', 'text', 'number', 'date'] as const;
export type FieldHolds = (typeof FIELD_HOLDS)[number];

/** Ids of choices, a text or a day (YYYY-MM-DD), or a number. A concept without a value has none, so there is no empty one. */
export type FieldValue = readonly Id[] | string | number;

/** Something that the user wants to note about every concept. It belongs to the workspace, its value to the concept. */
export interface Field extends Timestamps {
  id: Id;
  name: string;
  /** Never changes. */
  holds: FieldHolds;
  /** Whether a concept can have several choices. */
  isMultiple: boolean;
  order: number;
}
