import type { Field, FieldHolds } from '../entities/field';
import { nameOfField } from '../field-values';

/**
 * What a filter can ask. `any` and `none` compare with values, or with the words of a text, `empty` and `filled` ask whether there is something at all. The next three are for numbers.
 * `before` and `after` take a day, and `within` a number of days, of which today is the last.
 */
export const TABLE_OPERATORS = [
  'any',
  'none',
  'empty',
  'filled',
  'equal',
  'more',
  'less',
  'before',
  'after',
  'within',
] as const;
export type TableOperator = (typeof TABLE_OPERATORS)[number];

/** Something about a concept that a table view can show, sort by or ask for. */
export interface TableField {
  /** As columns, sorting and filters name it: “status”, or “field:<id>” for one that the user has made. */
  name: string;
  /** Null when it is only known whether there is something, such as a text. */
  holds: FieldHolds | null;
  /** None when no filter can ask for it. */
  operators: readonly TableOperator[];
  /** Everything that is a column can be sorted by. */
  isColumn: boolean;
  /** The one that the user has made. */
  own?: Field;
}

const PRESENCE = ['empty', 'filled'] as const;
const ASKED: Readonly<Record<FieldHolds, readonly TableOperator[]>> = {
  choices: ['any', 'none', ...PRESENCE],
  text: ['any', 'none', ...PRESENCE],
  number: ['equal', 'more', 'less', ...PRESENCE],
  date: ['before', 'after', 'within', ...PRESENCE],
};
/** What can be asked of a field that the user has made. */
export const operatorsFor = (holds: FieldHolds): readonly TableOperator[] => ASKED[holds];

/** Of what every concept has. */
const ALWAYS: Readonly<Record<FieldHolds, readonly TableOperator[]>> = {
  choices: ['any', 'none'],
  text: ['any', 'none'],
  number: ['equal', 'more', 'less'],
  date: ['before', 'after', 'within'],
};

const readyMade = (
  name: string,
  holds: FieldHolds | null,
  operators: readonly TableOperator[],
  isColumn = true,
): TableField => ({ name, holds, operators, isColumn });

/** In the order in which they are offered. */
const READY_MADE: readonly TableField[] = [
  readyMade('title', 'text', []),
  readyMade('otherNames', 'text', []),
  readyMade('type', 'choices', ASKED.choices),
  readyMade('topics', 'choices', ASKED.choices),
  readyMade('status', 'choices', ALWAYS.choices),
  readyMade('priority', 'choices', ALWAYS.choices),
  // Its values are the ratings and “never”.
  readyMade('result', 'choices', ALWAYS.choices),
  readyMade('practiced', 'date', ASKED.date),
  readyMade('missed', 'text', ASKED.text),
  readyMade('usedIn', 'number', ALWAYS.number),
  readyMade('updated', 'date', ALWAYS.date),
  readyMade('created', 'date', ALWAYS.date),
  /** The name. */
  readyMade('words', 'text', ALWAYS.text, false),
  readyMade('document', null, PRESENCE, false),
  /** Any drawing on its page. */
  readyMade('drawing', null, PRESENCE, false),
  /** The concepts at the other ends of its lines. */
  readyMade('connectedTo', 'choices', ASKED.choices, false),
];

/** They are about practice, which Life does not have. */
const ABOUT_PRACTICE: readonly string[] = ['result', 'practiced', 'missed'];

const ownField = (own: Field): TableField => ({
  name: nameOfField(own.id),
  holds: own.holds,
  operators: ASKED[own.holds],
  isColumn: true,
  own,
});

/** The field `fld_type` is not among those that the user has made: it is the ready-made “type”. */
const isOwn = ({ id }: Field): boolean => id !== 'fld_type';

/** Everything that can be shown, sorted by and asked for in a workspace. */
export const tableFields = (fields: Iterable<Field>, isPracticed: boolean): TableField[] => [
  ...READY_MADE.filter(({ name }) => isPracticed || !ABOUT_PRACTICE.includes(name)),
  ...[...fields]
    .filter(isOwn)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map(ownField),
];

/** Undefined for one that was deleted, or that only a later version of the app knows. */
export function tableFieldCalled(
  name: string,
  fields: Pick<ReadonlyMap<string, Field>, 'get'>,
  ownId: string | null,
): TableField | undefined {
  if (ownId === null) return READY_MADE.find((field) => field.name === name);
  const own = fields.get(ownId);
  return own && isOwn(own) ? ownField(own) : undefined;
}
