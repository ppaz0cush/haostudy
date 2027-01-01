import type { ColorName, Id, Timestamps } from './common';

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
  /** Whether a concept can have several choices. Never changes either. */
  isMultiple: boolean;
  order: number;
}

/** One of the values that a field with choices can have. */
export interface Choice extends Timestamps {
  id: Id;
  /** Never changes. */
  fieldId: Id;
  name: string;
  color: ColorName;
  /** Among those of the same field. */
  order: number;
}

/** What kind of thing a concept is. Its choices are the types, and a concept has one of them as its `typeId` instead of in `values`. */
export const TYPE_FIELD_ID = 'fld_type';
export const IDEA_TYPE_ID = 'cho_idea';
export const WIKI_TYPE_ID = 'cho_wiki';
/** Only in Tech, because nothing is practiced in Life. */
export const QUESTION_TYPE_ID = 'cho_question';
export const TEMPLATE_TYPE_ID = 'cho_template';

/** The app itself does something with these, so they always exist. */
export const PERMANENT_IDS: readonly Id[] = [TYPE_FIELD_ID, QUESTION_TYPE_ID, TEMPLATE_TYPE_ID];
