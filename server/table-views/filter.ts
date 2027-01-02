import { z } from '@hono/zod-openapi';
import {
  ANY_DATE,
  COMBINATORS,
  EMPTY_TABLE_FILTER,
  isDay,
  isRuleGroup,
  LINK_MATCHES,
  MOST_CONDITIONS,
  nameOfField,
  NO_TABLE_CONDITIONS,
  PRIORITIES,
  RESULTS,
  rulesOf,
  STATUSES,
  TABLE_OPERATORS,
  tableFields,
  TYPE_FIELD_ID,
  type DateFilter,
  type Id,
  type TableConditions,
  type TableField,
  type TableFilter,
  type TableRule,
  type Topic,
} from '@/domain';
import {
  findChoice,
  findOwnField,
  nameOfChoice,
  publicName,
  type KnownNames,
} from '../fields/names';
import { describeIssues } from '../http/issues';
import { ApiError } from '../http/errors';
import { dateFilterFrom, FORM_OF_DATES, textOfDates } from '../shared/dates';
import { within } from '../shared/steps';

/** What a filter can name, and whether anything is practiced in this workspace. */
export interface KnownToPrograms extends KnownNames {
  topics: ReadonlyMap<Id, Topic>;
  isPracticed: boolean;
}

/** The same with the concepts that somebody has named (`conceptsIn`), as far as they exist. */
export interface KnownToFilters extends KnownToPrograms {
  concepts: ReadonlySet<Id>;
}

const texts = z.array(z.string()).max(200);

const rule = z
  .strictObject({
    field: z.string().min(1).meta({
      description:
        'The id or the name of a field of the user, or one of: type, topics, status, priority, result, practiced, missed, usedIn (in how many drawings, links and lines it is used), document (whether its page has something), drawing (whether there is a drawing on its page), connectedTo (concepts at the other end of a line), updated, created, words (its name)',
    }),
    operator: z.enum(TABLE_OPERATORS).meta({
      description:
        'any and none: it has one of the values or none of them; for texts, whether it contains the words. empty, filled: whether there is something. equal, more, less: for numbers. before, after: for dates, with a day. within: in the last days, with their number',
    }),
    value: texts.optional().meta({
      description:
        'Names or ids of choices and types, ids of topics and concepts, or one text, number or day. Not for empty and filled',
    }),
    muted: z.boolean().optional().meta({ description: 'true: it is kept, but switched off' }),
  })
  .meta({ description: 'One condition' });
type GivenRule = z.output<typeof rule>;

const group = z.strictObject({
  combinator: z.enum(COMBINATORS),
  negated: z.boolean().optional(),
  rules: z.array(rule),
});
const conditions = z.strictObject({
  combinator: z.enum(COMBINATORS),
  rules: z.array(
    z.union([group, rule], {
      error:
        'is no condition. It needs field and operator, and mostly value (a list of texts). A group has combinator, negated (true wants the opposite) and rules',
    }),
  ),
});

const dated = (what: string) =>
  z.string().meta({
    description: `Only what was ${what} on certain days. 7: within the last 7 days, of which today is the last. 2027-01-01..2027-01-31: from one day to another, both included; one of them can be missing, as in 2027-01-01..`,
  });

/** Which concepts are meant. A list and a table view take the same, so whoever has tried something in a list can keep it. */
export const filterFields = {
  text: z.string().meta({ description: 'Only what has all of these words in its name' }),
  topicIds: texts.meta({
    description: 'Only what is about one of these topics, or about one below them',
  }),
  topicMatch: z.enum(LINK_MATCHES).meta({
    description:
      'any (if you leave it out): has at least one of topicIds. none: has none of them. empty: has no topic at all. filled: has at least one, whichever',
  }),
  type: texts.meta({
    description:
      'Only these types, by name or id, such as "question". Templates are left out unless you ask for them here',
  }),
  status: z.array(z.enum(STATUSES)).meta({ description: 'How good the page is, one of these' }),
  priority: z.array(z.enum(PRIORITIES)).meta({ description: 'One of these' }),
  result: z.array(z.enum(RESULTS)).meta({
    description:
      'How well he knew it the last time, one of these. never: not practiced, or more than 3 months ago',
  }),
  updated: dated('changed last'),
  created: dated('made'),
  practiced: dated('practiced last'),
  where: z.array(rule).max(MOST_CONDITIONS).meta({
    description:
      'Conditions about every other field, also those of the user, and for what the filters above cannot say about theirs, such as a status that is not new. All of them have to be true, in addition to the filters above',
  }),
  advanced: z.string().max(10_000).meta({
    description:
      'Only for what needs "or", "not" or a group, as JSON: {"combinator":"or","rules":[{"field":"priority","operator":"any","value":["high"]},{"combinator":"and","negated":true,"rules":[…]}]}. The rules are those of `where`. An empty text takes it away',
  }),
};
export type GivenFilter = Partial<{
  [K in keyof typeof filterFields]: z.output<(typeof filterFields)[K]> | undefined;
}>;
const NAMES = Object.keys(filterFields) as (keyof GivenFilter)[];

/** The filters among these fields, and the rest. */
export function splitFilter<T extends GivenFilter>(
  given: T,
): [filter: GivenFilter, rest: Omit<T, keyof GivenFilter>] {
  const entries = Object.entries(given);
  const isFilter = ([name]: [string, unknown]) => (NAMES as string[]).includes(name);
  return [
    Object.fromEntries(entries.filter((entry) => isFilter(entry) && entry[1] !== undefined)),
    Object.fromEntries(entries.filter((entry) => !isFilter(entry))) as Omit<T, keyof GivenFilter>,
  ];
}

const refuse = (place: string, problem: string): never => {
  throw new ApiError('bad_request', `body.${place}: ${problem}`);
};

function toDates(given: string, place: string): DateFilter {
  if (given.trim() === '' || given.trim() === '0') return ANY_DATE;
  return dateFilterFrom(given.trim()) ?? refuse(place, FORM_OF_DATES);
}

const topicsFrom = (
  ids: readonly string[],
  { topics }: KnownToPrograms,
  place: string,
  before: readonly Id[] = [],
): Id[] => {
  const missing = ids.find((id) => !topics.has(id) && !before.includes(id));
  if (missing === undefined) return [...ids];
  return refuse(place, `there is no topic "${missing}". GET /topics lists all`);
};

/** The concepts that conditions name. Whoever turns these into a filter has to look which of them exist. */
export function conceptsIn({ where = [], advanced }: GivenFilter): Id[] {
  const { success, data } = conditions.safeParse(advanced && jsonIn(advanced));
  const nested = success
    ? data.rules.flatMap((part) => ('rules' in part ? part.rules : [part]))
    : [];
  return [...where, ...nested].flatMap(({ field, value = [] }) =>
    field.trim() === 'connectedTo' ? value : [],
  );
}

/** Undefined when it is none. */
function jsonIn(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const sameAs = ({ field, operator, value = [], muted = false }: GivenRule): string =>
  JSON.stringify([field, operator, value, muted]);

/**
 * What is given replaces that part of the filter, and everything else stays as it was `before`. So whoever changes one condition sends all of them back, also those about something
 * that was deleted, or that is not finished. Such a one is taken over as it was.
 */
export function toTableFilter(
  given: GivenFilter,
  known: KnownToFilters,
  before: TableFilter = EMPTY_TABLE_FILTER,
): TableFilter {
  const say = sayIn(known);
  const kept = new Map(rulesOf(before).map((it) => [sameAs(say(it)), it]));
  const toRule = (it: GivenRule) => kept.get(sameAs(it)) ?? newRule(it, known);
  const { topicIds, type, status, priority, result, updated, created, practiced } = given;
  if (!known.isPracticed && (result?.length || practiced)) {
    refuse(result?.length ? 'result' : 'practiced', NOT_PRACTICED);
  }
  const filter: TableFilter = {
    ...before,
    ...(given.text !== undefined && { text: given.text }),
    ...(topicIds && { topicIds: topicsFrom(topicIds, known, 'topicIds', before.topicIds) }),
    ...(given.topicMatch && { topicMatch: given.topicMatch }),
    ...(type && {
      typeIds: type.map((one) =>
        before.typeIds.includes(one) ? one : findChoice(known, TYPE_FIELD_ID, one, 'body.type').id,
      ),
    }),
    ...(status && { statuses: status }),
    ...(priority && { priorities: priority }),
    ...(result && { results: result }),
    ...(updated !== undefined && { updated: toDates(updated, 'updated') }),
    ...(created !== undefined && { created: toDates(created, 'created') }),
    ...(practiced !== undefined && { practiced: toDates(practiced, 'practiced') }),
    ...(given.where && {
      rules: given.where.map((one, index) => within(`body.where.${index}`, () => toRule(one))),
    }),
    ...(given.advanced !== undefined && { advanced: toConditions(given.advanced, toRule) }),
  };
  // The database takes a limited number of values with one request.
  if (rulesOf(filter).length > MOST_CONDITIONS) {
    refuse(
      'where',
      `there can be ${MOST_CONDITIONS} conditions at most, together with \`advanced\``,
    );
  }
  return filter;
}

const NOT_PRACTICED = 'nothing is practiced in Life, so no concept there has this';

function toConditions(text: string, toRule: (given: GivenRule) => TableRule): TableConditions {
  if (text.trim() === '') return NO_TABLE_CONDITIONS;
  const json = jsonIn(text);
  if (json === undefined) return refuse('advanced', 'has to be JSON');
  const { success, data, error } = conditions.safeParse(json);
  if (!success) return refuse('advanced', describeIssues(error));
  return {
    combinator: data.combinator,
    rules: data.rules.map((part, index) =>
      within(`body.advanced.rules.${index}`, () =>
        'rules' in part
          ? {
              combinator: part.combinator,
              negated: part.negated ?? false,
              rules: part.rules.map((one, at) => within(`body.rules.${at}`, () => toRule(one))),
            }
          : toRule(part),
      ),
    ),
  };
}

/** By the name that the app has for a ready-made one, and by the id or name for one of the user. */
function findField(given: string, known: KnownToPrograms): TableField {
  const all = tableFields(known.fields.values(), known.isPracticed);
  const name = given.trim();
  const ready = all.find((field) => !field.own && field.name === name);
  if (ready && ready.operators.length > 0) return ready;
  if (name === 'title') return refuse('field', 'ask for the words of a name with "words"');
  const readyMade = all.flatMap((field) =>
    field.own || field.operators.length === 0 ? [] : field.name,
  );
  try {
    const { id } = findOwnField(known, name, 'body.field');
    return all.find((field) => field.own?.id === id)!;
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    throw new ApiError(error.code, `${error.message}. Ready-made: ${readyMade.join(', ')}`);
  }
}

const VALUES: Readonly<Record<string, readonly string[]>> = {
  status: STATUSES,
  priority: PRIORITIES,
  result: RESULTS,
};

function newRule(
  { field: named, operator, value = [], muted = false }: GivenRule,
  known: KnownToFilters,
): TableRule {
  const field = findField(named, known);
  const { name, own, operators } = field;
  if (!operators.includes(operator)) {
    refuse(
      'operator',
      `"${named}" can be asked with ${operators.join(', ')}, not with ${operator}`,
    );
  }
  const done = (converted: readonly (string | number)[]): TableRule => ({
    field: own ? nameOfField(own.id) : name,
    operator,
    value: converted,
    muted,
  });
  if (operator === 'empty' || operator === 'filled') return done([]);
  const [first] = value;
  if (first === undefined) return refuse('value', 'is needed for this operator');
  switch (operator) {
    case 'equal':
    case 'more':
    case 'less':
    case 'within': {
      const number = Number(first);
      if (!Number.isFinite(number) || (operator === 'within' && number < 1)) {
        refuse(
          'value',
          operator === 'within' ? 'has to be a number of days' : 'has to be a number',
        );
      }
      return done([number]);
    }
    case 'before':
    case 'after':
      return isDay(first) ? done([first]) : refuse('value', 'has to be a day, such as 2027-01-31');
    case 'any':
    case 'none':
      return done(toValues(field, value, known));
  }
}

function toValues({ name, own, holds }: TableField, value: string[], known: KnownToFilters) {
  if (holds === 'text') return [value.join(' ')];
  if (own) return value.map((one) => findChoice(known, own.id, one, 'body.value').id);
  if (name === 'type') {
    return value.map((one) => findChoice(known, TYPE_FIELD_ID, one, 'body.value').id);
  }
  if (name === 'topics') return topicsFrom(value, known, 'value');
  if (name === 'connectedTo') {
    const missing = value.find((id) => !known.concepts.has(id));
    return missing === undefined
      ? value
      : refuse('value', `there is no concept "${missing}". GET /search finds their ids`);
  }
  const allowed = VALUES[name];
  const wrong = allowed && value.find((one) => !allowed.includes(one));
  return wrong === undefined
    ? value
    : refuse('value', `"${wrong}" is none of ${allowed!.join(', ')}`);
}

/** A condition as programs see it. What was deleted has its id instead of its name. */
function sayIn(known: KnownToPrograms): (rule: TableRule) => GivenRule {
  const fields = tableFields(known.fields.values(), known.isPracticed);
  return ({ field: name, operator, value, muted }) => {
    const field = fields.find((one) => one.name === name);
    const isChoice = field && (field.own ?? name === 'type') && field.holds === 'choices';
    const said = isChoice ? choiceNames(known, value) : value.map(String);
    return {
      field: publicName(name),
      operator,
      ...(said.length > 0 && { value: said }),
      ...(muted && { muted }),
    };
  };
}

const choiceNames = (known: KnownToPrograms, ids: readonly (string | number)[]): string[] =>
  ids.map((id) => {
    const choice = known.choices.get(String(id));
    return choice ? nameOfChoice(known, choice) : String(id);
  });

/** The other way round: the filters of `filterFields` that say the same. Only those that are set. */
export function fromTableFilter(filter: TableFilter, known: KnownToPrograms): GivenFilter {
  const { topicMatch, rules = [], advanced } = filter;
  const say = sayIn(known);
  const parts = advanced.rules.map((part): GivenRule | z.output<typeof group> => {
    if (!isRuleGroup(part)) return say(part);
    const { combinator, negated } = part;
    return { combinator, ...(negated && { negated }), rules: part.rules.map(say) };
  });
  const said: GivenFilter = {
    text: filter.text,
    topicIds: [...filter.topicIds],
    topicMatch: topicMatch === 'any' ? undefined : topicMatch,
    type: choiceNames(known, filter.typeIds),
    status: [...filter.statuses],
    priority: [...filter.priorities],
    result: [...filter.results],
    updated: textOfDates(filter.updated),
    created: textOfDates(filter.created),
    practiced: textOfDates(filter.practiced),
    where: rules.map(say),
    advanced:
      parts.length > 0
        ? JSON.stringify({ combinator: advanced.combinator, rules: parts })
        : undefined,
  };
  return Object.fromEntries(Object.entries(said).filter(([, value]) => value?.length));
}
