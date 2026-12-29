import { PRIORITIES, STATUSES, type Id } from '../entities/common';
import { CONFIDENCE_LEVELS } from '../entities/question';
import type { LinkMatch } from './link-match';
import { queryWords } from './text';

/**
 * The advanced filter: any number of conditions, joined by "and" or "or", with one level of groups. They apply in addition
 * to the filters that have a button of their own. The names are those of React Query Builder, so that a library could
 * take over the editor without changing what is stored.
 */
export const COMBINATORS = ['and', 'or'] as const;
export type Combinator = (typeof COMBINATORS)[number];

export interface Rule<F extends string = string> {
  field: F;
  /** `any` and `none` compare with `value`, `empty` and `filled` ask whether there is something at all. */
  operator: LinkMatch;
  /** Ids, fixed values, one text, or a number of days. */
  value: (string | number)[];
  /** Kept, but switched off for a moment. */
  muted: boolean;
}

export interface RuleGroup<F extends string = string> {
  combinator: Combinator;
  rules: Rule<F>[];
}

export interface Conditions<F extends string = string> {
  combinator: Combinator;
  rules: (Rule<F> | RuleGroup<F>)[];
}

export const NO_CONDITIONS: Conditions<never> = { combinator: 'and', rules: [] };

/** What a condition can ask of each field: for values, for whether there is something, or both. */
const ASKS = {
  words: ['any', 'none'],
  topics: ['any', 'none', 'empty', 'filled'],
  concepts: ['any', 'none', 'empty', 'filled'],
  status: ['any', 'none'],
  priority: ['any', 'none'],
  confidence: ['any', 'none'],
  reviewed: ['any', 'none', 'empty', 'filled'],
  answer: ['empty', 'filled'],
  document: ['empty', 'filled'],
  connections: ['empty', 'filled'],
} as const satisfies Record<string, readonly LinkMatch[]>;
export type ConditionField = keyof typeof ASKS;

/** Including those that are switched off. The database takes a limited number of values with one request. */
export const MOST_CONDITIONS = 30;

export const QUESTION_FIELDS = [
  'topics',
  'concepts',
  'status',
  'priority',
  'confidence',
  'reviewed',
  'answer',
  'words',
] as const satisfies readonly ConditionField[];
export type QuestionField = (typeof QUESTION_FIELDS)[number];

export const CONCEPT_FIELDS = [
  'topics',
  'status',
  'priority',
  'document',
  'connections',
  'words',
] as const satisfies readonly ConditionField[];
export type ConceptField = (typeof CONCEPT_FIELDS)[number];

export const BOARD_FIELDS = [
  'topics',
  'concepts',
  'priority',
  'words',
] as const satisfies readonly ConditionField[];
export type BoardField = (typeof BOARD_FIELDS)[number];

export const operatorsOf = (field: ConditionField): readonly LinkMatch[] => ASKS[field];

/** The values that a condition can compare with, for the fields that only have a few. */
export const CONDITION_VALUES: Partial<Record<ConditionField, readonly (string | number)[]>> = {
  status: STATUSES,
  priority: PRIORITIES,
  confidence: [0, ...CONFIDENCE_LEVELS],
};

export const isGroup = <F extends string>(rule: Rule<F> | RuleGroup<F>): rule is RuleGroup<F> =>
  'rules' in rule;

/** All of them, also those in groups. */
export const rulesIn = <F extends string>(conditions: Conditions<F> | undefined): Rule<F>[] =>
  conditions?.rules.flatMap((rule) => (isGroup(rule) ? rule.rules : [rule])) ?? [];

/** A hundred years: with many more, there would be no date to compare with. */
export const MOST_DAYS = 36_500;

/** Whether a condition says something already. One that is only half chosen must not hide or show anything. */
function isActive({ field, operator, value, muted }: Rule): boolean {
  if (
    muted ||
    !(ASKS[field as ConditionField] as readonly LinkMatch[] | undefined)?.includes(operator)
  ) {
    return false;
  }
  if (operator === 'empty' || operator === 'filled') return true;
  const [first] = value;
  if (first === undefined) return false;
  if (field === 'words') return queryWords(String(first)).length > 0;
  // Dates that are too far away are no dates any more.
  if (field === 'reviewed') return Number(first) >= 0 && Number(first) <= MOST_DAYS;
  return true;
}

/**
 * Puts the active conditions together, in the app to a function and on the server to SQL. Whatever says nothing is left out
 * before, together with groups that are empty then: as a part of "or" it would let everything through. Null means that
 * there is no condition at all.
 */
export function foldConditions<F extends string, R>(
  { combinator, rules }: Conditions<F>,
  convert: (rule: Rule<F>) => R,
  join: (combinator: Combinator, parts: R[]) => R,
): R | null {
  const parts = rules.flatMap((rule) => {
    if (!isGroup(rule)) return isActive(rule) ? [convert(rule)] : [];
    const group = foldConditions<F, R>(rule, convert, join);
    return group === null ? [] : [group];
  });
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : join(combinator, parts);
}

/** What a field says about a record. Those without values or without emptiness lack one of them. */
export interface Fact<T> {
  has?: (value: Rule['value']) => (record: T) => boolean;
  isFilled?: (record: T) => boolean;
}

export const linkFact = <T>(linksOf: (record: T) => readonly Id[]): Fact<T> => ({
  has: (value) => {
    const ids = new Set(value);
    return (record) => linksOf(record).some((id) => ids.has(id));
  },
  isFilled: (record) => linksOf(record).length > 0,
});

export const valueFact = <T>(valueOf: (record: T) => string | number): Fact<T> => ({
  has: (value) => {
    const values = new Set(value);
    return (record) => values.has(valueOf(record));
  },
});

export function matchConditions<T, F extends string>(
  conditions: Conditions<F>,
  facts: Record<F, Fact<T>>,
): (record: T) => boolean {
  type Test = (record: T) => boolean;
  const matches = foldConditions<F, Test>(
    conditions,
    ({ field, operator, value }) => {
      const { has, isFilled } = facts[field];
      const isPositive = operator === 'any' || operator === 'filled';
      const test = operator === 'any' || operator === 'none' ? has?.(value) : isFilled;
      return (record) => test?.(record) === isPositive;
    },
    (combinator, tests) =>
      combinator === 'and'
        ? (record) => tests.every((test) => test(record))
        : (record) => tests.some((test) => test(record)),
  );
  return matches ?? (() => true);
}

/** How many conditions there are, and how many of them say something. */
export function countConditions(conditions: Conditions): { active: number; all: number } {
  const rules = rulesIn(conditions);
  return { active: rules.filter(isActive).length, all: rules.length };
}

/**
 * What a new record gets, so that it appears in the filtered list: the topics or concepts of a filter, and those that the
 * conditions ask of everything.
 */
export function linksToInherit(
  chosen: readonly Id[],
  match: LinkMatch,
  { combinator, rules }: Conditions,
  field: 'topics' | 'concepts',
): Id[] {
  const active = rules.filter((rule) =>
    isGroup(rule) ? rule.rules.some(isActive) : isActive(rule),
  );
  const isForAll = combinator === 'and' || active.length === 1;
  const asked = active.flatMap((rule) =>
    isForAll && !isGroup(rule) && rule.field === field && rule.operator === 'any'
      ? rule.value.map(String)
      : [],
  );
  return [...new Set([...(match === 'any' ? chosen : []), ...asked])];
}
