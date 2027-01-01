import type { Id, Priority, Status } from '../entities/common';
import type { Concept } from '../entities/concept';
import { TEMPLATE_TYPE_ID, type Choice, type Field } from '../entities/field';
import { RATINGS, type Rating } from '../entities/practice-result';
import type { TableView } from '../entities/table-view';
import type { Topic } from '../entities/topic';
import { isDay, ownFieldIn, valueOf } from '../field-values';
import { MOST_DAYS, type Combinator } from './conditions';
import { ANY_DATE, dayOf, matchesDate, type DateFilter } from './date-filter';
import type { LinkMatch } from './link-match';
import { tableFieldCalled, type TableField, type TableOperator } from './table-fields';
import { containsWords, queryWords } from './text';
import { withAllBelow } from './tree';

/** How well the user knew a concept the last time. “never” also when that was too long ago. */
export const RESULTS = [...RATINGS, 'never'] as const;
export type ResultFilterValue = Rating | 'never';

export interface TableRule {
  /** As `TableField.name`. */
  field: string;
  operator: TableOperator;
  /** Ids or fixed values, of which one is enough, or one text, number, day or number of days. */
  value: readonly (string | number)[];
  /** Kept, but switched off for a moment. */
  muted: boolean;
}
export interface TableRuleGroup {
  combinator: Combinator;
  /** Whether it wants the opposite. */
  negated: boolean;
  rules: readonly TableRule[];
}
export interface TableConditions {
  combinator: Combinator;
  rules: readonly (TableRule | TableRuleGroup)[];
}

/** Which concepts a table view shows. Values inside one property are alternatives, and different properties must all match, as must the advanced filter. */
export interface TableFilter {
  /** Words in the name. */
  text: string;
  /** Each stands for everything below it as well. */
  topicIds: readonly Id[];
  topicMatch: LinkMatch;
  typeIds: readonly Id[];
  statuses: readonly Status[];
  priorities: readonly Priority[];
  results: readonly ResultFilterValue[];
  updated: DateFilter;
  created: DateFilter;
  practiced: DateFilter;
  /**
   * For every other field, also those of the user: each has a button once it is asked for. All of them must match, whatever `advanced` says. Missing when there is none, as in table
   * views from before.
   */
  rules?: readonly TableRule[] | undefined;
  advanced: TableConditions;
}

export const NO_TABLE_CONDITIONS: TableConditions = { combinator: 'and', rules: [] };
export const EMPTY_TABLE_FILTER: TableFilter = {
  text: '',
  topicIds: [],
  topicMatch: 'any',
  typeIds: [],
  statuses: [],
  priorities: [],
  results: [],
  updated: ANY_DATE,
  created: ANY_DATE,
  practiced: ANY_DATE,
  advanced: NO_TABLE_CONDITIONS,
};

/** Every rule in it, also those in groups. */
export const rulesOf = ({ rules = [], advanced }: TableFilter): TableRule[] => [
  ...rules,
  ...advanced.rules.flatMap((part) => (isRuleGroup(part) ? part.rules : [part])),
];

export const isRuleGroup = (rule: TableRule | TableRuleGroup): rule is TableRuleGroup =>
  'rules' in rule;

/** After these days, nobody can rely on a result any more. */
export const FORGOTTEN_AFTER_DAYS = 90;
const DAY_MS = 86_400_000;
/** The last moment of which the results are forgotten. */
export const forgottenSince = (now: number): string =>
  new Date(now - FORGOTTEN_AFTER_DAYS * DAY_MS).toISOString();

/** What a filter, a column and practice go by, and not `lastResult`, which can be too old. */
export const resultOf = (
  { lastResult, practicedAt }: Pick<Concept, 'lastResult' | 'practicedAt'>,
  forgotten: string,
): ResultFilterValue =>
  lastResult && practicedAt && practicedAt > forgotten ? lastResult : 'never';

/** One question about a concept. Everything that a filter can ask is one of these. */
export type FilterQuestion =
  /** Whether it has at least one of these values. */
  | { ask: 'has'; field: TableField; values: readonly string[] }
  | { ask: 'filled'; field: TableField }
  | { ask: 'contains'; field: TableField; words: readonly string[] }
  | { ask: 'equal' | 'more' | 'less'; field: TableField; number: number }
  /** From one day to another, both included, where the user is. A missing end is open. */
  | { ask: 'days'; field: TableField; from: string | null; to: string | null };

/** What a filter means: questions, put together. */
export type Meaning =
  FilterQuestion | { all: readonly Meaning[] } | { some: readonly Meaning[] } | { not: Meaning };

/** What exists. A filter may name what was deleted, and says nothing about it then. */
export interface KnownToFilter {
  fields: Pick<ReadonlyMap<Id, Field>, 'get'>;
  choices: ReadonlyMap<Id, Choice>;
  topics: ReadonlyMap<Id, Pick<Topic, 'id' | 'parentId'>>;
  /** Only those that the filter names. */
  concepts: Pick<ReadonlySet<Id>, 'has'>;
}

const ready = (name: string): TableField => tableFieldCalled(name, new Map(), null)!;

/** So many days later, or earlier. */
export const moveDay = (day: string, by: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);

/** In which order the combinators are applied: like in a sentence, each group for itself. Nothing at all when nothing is asked. */
const join = (combinator: Combinator, parts: readonly Meaning[]): Meaning | null =>
  parts.length < 2 ? (parts[0] ?? null) : combinator === 'and' ? { all: parts } : { some: parts };

/**
 * What a filter says today. The app makes a function of it (`filterTable`) and the server SQL (`server/shared/table-filter.ts`), so what it means is written only once. What is half chosen, switched
 * off or was deleted is left out before, together with groups that are empty then, because it would let everything through in an “or”. `today` is the day where the user is. Who puts several
 * filters together says for all of them whether one of them asks for templates.
 */
export function meaningOf(
  filter: TableFilter,
  known: KnownToFilter,
  today: string,
  wantsTemplates: boolean = asksForTemplates(filter),
): Meaning {
  const typed = (name: string, values: readonly string[]): Meaning[] =>
    values.length > 0 ? [{ ask: 'has', field: ready(name), values }] : [];
  const dated = (name: string, { ...dates }: DateFilter): Meaning[] => {
    const field = ready(name);
    if (dates.type === 'last') return [lastDays(field, dates.days, today)];
    if (dates.type === 'any' || (!dates.from && !dates.to)) return [];
    return [{ ask: 'days', field, from: dates.from, to: dates.to }];
  };
  const words = queryWords(filter.text);
  const topics = rule(known, today, {
    field: 'topics',
    operator: filter.topicMatch,
    value: filter.topicIds,
    muted: false,
  });
  const conditions = filter.advanced.rules.flatMap((part): Meaning[] => {
    if (!isRuleGroup(part)) return rule(known, today, part) ?? [];
    const group = join(
      part.combinator,
      part.rules.flatMap((one) => rule(known, today, one) ?? []),
    );
    return group ? [part.negated ? { not: group } : group] : [];
  });
  return {
    all: [
      ...(words.length > 0 ? [{ ask: 'contains' as const, field: ready('words'), words }] : []),
      ...(topics ?? []),
      ...typed(
        'type',
        filter.typeIds.filter((id) => known.choices.has(id)),
      ),
      ...typed('status', filter.statuses),
      ...typed('priority', filter.priorities),
      ...typed('result', filter.results),
      ...dated('updated', filter.updated),
      ...dated('created', filter.created),
      ...dated('practiced', filter.practiced),
      ...(filter.rules ?? []).flatMap((one) => rule(known, today, one) ?? []),
      ...[join(filter.advanced.combinator, conditions) ?? []].flat(),
      ...(wantsTemplates
        ? []
        : [{ not: { ask: 'has', field: ready('type'), values: [TEMPLATE_TYPE_ID] } } as const]),
    ],
  };
}

/** Templates are only shown to somebody who asks for them. */
export const asksForTemplates = ({ typeIds, rules = [], advanced }: TableFilter): boolean =>
  typeIds.includes(TEMPLATE_TYPE_ID) ||
  [...rules, ...advanced.rules].some((part) => {
    const isNegated = isRuleGroup(part) && part.negated;
    return (isRuleGroup(part) ? part.rules : [part]).some(
      ({ field, operator, value, muted }) =>
        !muted &&
        field === 'type' &&
        operator === (isNegated ? 'none' : 'any') &&
        value.includes(TEMPLATE_TYPE_ID),
    );
  });

const lastDays = (field: TableField, days: number, today: string): Meaning => ({
  ask: 'days',
  field,
  from: moveDay(today, 1 - Math.min(Math.max(1, Math.floor(days)), MOST_DAYS)),
  // Something that was edited in the future was edited on a computer whose clock was wrong. A day that the user has chosen can lie ahead.
  to: field.own ? today : null,
});

/** The values of a rule that exist, and the topics with everything below them. */
function existingValues(
  { name, own }: TableField,
  value: TableRule['value'],
  { choices, topics, concepts }: KnownToFilter,
): string[] {
  const values = value.map(String);
  if (own) return values.filter((id) => choices.get(id)?.fieldId === own.id);
  switch (name) {
    case 'type':
      return values.filter((id) => choices.has(id));
    case 'topics':
      return [
        ...withAllBelow(
          topics.values(),
          values.filter((id) => topics.has(id)),
        ),
      ];
    case 'connectedTo':
      return values.filter((id) => concepts.has(id));
    default:
      return values;
  }
}

/** Null when it says nothing. */
function rule(known: KnownToFilter, today: string, given: TableRule): Meaning[] | null {
  const { operator, value, muted } = given;
  const field = tableFieldCalled(given.field, known.fields, ownFieldIn(given.field));
  if (muted || !field?.operators.includes(operator)) return null;
  const [first] = value;
  const opposite = (meaning: Meaning, isOpposite: boolean): Meaning[] => [
    isOpposite ? { not: meaning } : meaning,
  ];
  switch (operator) {
    case 'empty':
    case 'filled':
      return opposite({ ask: 'filled', field }, operator === 'empty');
    case 'any':
    case 'none': {
      if (field.holds === 'text') {
        const words = queryWords(String(first ?? ''));
        return words.length > 0
          ? opposite({ ask: 'contains', field, words }, operator === 'none')
          : null;
      }
      const values = existingValues(field, value, known);
      return values.length > 0
        ? opposite({ ask: 'has', field, values }, operator === 'none')
        : null;
    }
    case 'equal':
    case 'more':
    case 'less':
      return typeof first === 'number' && Number.isFinite(first)
        ? [{ ask: operator, field, number: first }]
        : null;
    case 'before':
      return isDay(first) ? [{ ask: 'days', field, from: null, to: moveDay(first, -1) }] : null;
    case 'after':
      return isDay(first) ? [{ ask: 'days', field, from: moveDay(first, 1), to: null }] : null;
    case 'within':
      return typeof first === 'number' && first >= 1 ? [lastDays(field, first, today)] : null;
  }
}

const ABOUT_USES: readonly string[] = ['usedIn', 'drawing'];
/** Whether only somebody who knows all texts and drawings can say what is in a table view, and in which order. */
export const asksAboutUses = ({ filter, layout }: Pick<TableView, 'filter' | 'layout'>): boolean =>
  rulesOf(filter).some(({ field, muted }) => !muted && ABOUT_USES.includes(field)) ||
  layout.sorting.some(({ id }) => ABOUT_USES.includes(id));

/** How many conditions there are, and how many of them say something. */
export function countTableConditions(
  { rules }: TableConditions,
  known: KnownToFilter,
): { active: number; all: number } {
  const all = rules.flatMap((part) => (isRuleGroup(part) ? part.rules : [part]));
  return {
    active: all.filter((one) => rule(known, '2027-01-01', one)).length,
    all: all.length,
  };
}

/** Everything that a concept itself does not know. `useEntities` has the first four, and `useUses` the next two. */
export interface TableContext extends KnownToFilter {
  topics: ReadonlyMap<Id, Topic>;
  /** In how many drawings, links and lines it appears. */
  countOf: (conceptId: Id) => number;
  hasDrawing: (conceptId: Id) => boolean;
  /** The concepts at the other ends of its lines. */
  connectedWith: (conceptId: Id) => readonly Id[];
  now: number;
}

type Test = (concept: Concept) => boolean;

/** The concepts that a table view shows, in the order in which they come. */
export function filterTable(
  concepts: Iterable<Concept>,
  filter: TableFilter,
  context: TableContext,
): Concept[] {
  const test = toTest(meaningOf(filter, context, dayOf(new Date(context.now))), context);
  return [...concepts].filter(test);
}

function toTest(meaning: Meaning, context: TableContext): Test {
  if ('not' in meaning) {
    const test = toTest(meaning.not, context);
    return (concept) => !test(concept);
  }
  if ('all' in meaning) {
    const tests = meaning.all.map((part) => toTest(part, context));
    return (concept) => tests.every((test) => test(concept));
  }
  if ('some' in meaning) {
    const tests = meaning.some.map((part) => toTest(part, context));
    return (concept) => tests.some((test) => test(concept));
  }
  return answer(meaning, context);
}

function answer(question: FilterQuestion, context: TableContext): Test {
  const { field } = question;
  switch (question.ask) {
    case 'has': {
      const values = new Set(question.values);
      const valuesOf = listsOf(field, context);
      return (concept) => valuesOf(concept).some((value) => values.has(value));
    }
    case 'filled':
      return isFilled(field, context);
    case 'contains': {
      const textOf = textsOf(field, context);
      return (concept) => containsWords(textOf(concept), question.words);
    }
    case 'days': {
      const { from, to } = question;
      const { own } = field;
      if (own) {
        return (concept) => {
          const day = valueOf(concept, own, context.choices);
          return typeof day === 'string' && (!from || day >= from) && (!to || day <= to);
        };
      }
      const today = new Date(context.now);
      const dates: DateFilter = { type: 'between', from, to };
      return (concept) => {
        const at = momentOf(field.name, concept);
        return at !== null && matchesDate(at, dates, today);
      };
    }
    default: {
      const { ask, number } = question;
      const numberOf = numbersOf(field, context);
      return (concept) => {
        const found = numberOf(concept);
        if (found === undefined) return false;
        return ask === 'equal'
          ? found === number
          : ask === 'more'
            ? found > number
            : found < number;
      };
    }
  }
}

/** The values of what has choices. */
function listsOf({ name, own }: TableField, context: TableContext) {
  if (own) {
    return (concept: Concept): readonly string[] =>
      (valueOf(concept, own, context.choices) as readonly Id[] | undefined) ?? [];
  }
  const forgotten = forgottenSince(context.now);
  const lists: Readonly<Record<string, (concept: Concept) => readonly string[]>> = {
    topics: ({ topicIds }) => topicIds,
    type: ({ typeId }) => (typeId && context.choices.has(typeId) ? [typeId] : []),
    status: ({ status }) => [status],
    priority: ({ priority }) => [priority],
    result: (concept) => [resultOf(concept, forgotten)],
    connectedTo: ({ id }) => context.connectedWith(id),
  };
  return lists[name] ?? (() => []);
}

function textsOf({ name, own }: TableField, { choices }: TableContext) {
  if (own) return (concept: Concept) => String(valueOf(concept, own, choices) ?? '');
  return name === 'missed' ? ({ missed }: Concept) => missed : ({ title }: Concept) => title;
}

function numbersOf({ own }: TableField, { choices, countOf }: TableContext) {
  if (!own) return ({ id }: Concept): number | undefined => countOf(id);
  return (concept: Concept) => valueOf(concept, own, choices) as number | undefined;
}

export function momentOf(name: string, concept: Concept): string | null {
  if (name === 'practiced') return concept.practicedAt;
  return name === 'created' ? concept.createdAt : concept.updatedAt;
}

function isFilled(field: TableField, context: TableContext): Test {
  const { name, own } = field;
  if (own) return (concept) => valueOf(concept, own, context.choices) !== undefined;
  if (field.holds === 'choices') {
    const valuesOf = listsOf(field, context);
    return (concept) => valuesOf(concept).length > 0;
  }
  switch (name) {
    case 'practiced':
      return ({ practicedAt }) => practicedAt !== null;
    case 'missed':
      return ({ missed }) => missed !== '';
    case 'drawing':
      return ({ id }) => context.hasDrawing(id);
    default:
      return ({ documentId }) => documentId !== null;
  }
}
