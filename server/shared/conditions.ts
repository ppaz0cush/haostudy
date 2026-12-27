import { z } from '@hono/zod-openapi';
import { conditionsSchema, type TableName } from '@/contract';
import {
  CONDITION_VALUES,
  foldConditions,
  MOST_CONDITIONS,
  operatorsOf,
  queryWords,
  rulesIn,
  type Conditions,
  type ConditionField,
  type Rule,
} from '@/domain';
import { CURRENT_WORKSPACE, matchesLinks, isOneOf, type Condition } from './selection';

function problemIn({ field, operator, value }: Rule<ConditionField>): string | undefined {
  if (!operatorsOf(field).includes(operator)) {
    return `${field} cannot be compared with ${operator}, but with ${operatorsOf(field).join(', ')}`;
  }
  const known = CONDITION_VALUES[field];
  const wrong = value.find((one) => known && !known.includes(one));
  if (wrong !== undefined) return `${field} cannot be "${wrong}", but ${known?.join(', ')}`;
  if (field === 'reviewed' && !(Number(value[0] ?? 0) >= 0)) {
    return 'reviewed is compared with a number of days, such as [30]';
  }
  return undefined;
}

/** The advanced filter of the app, only with what it can ask for. */
export const conditionsFor = <F extends ConditionField>(fields: readonly F[]) =>
  conditionsSchema(fields).superRefine((conditions, context) => {
    const rules = rulesIn(conditions);
    const [problem] =
      rules.length > MOST_CONDITIONS
        ? [`can have ${MOST_CONDITIONS} conditions at most`]
        : rules.flatMap((rule) => problemIn(rule) ?? []);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  });

export const jsonText = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: 'custom', message: 'has to be JSON' });
    return z.NEVER;
  }
});

/** The advanced filter as a parameter of an address. */
export const advancedFilter = <F extends ConditionField>(fields: readonly F[]) =>
  jsonText
    .pipe(conditionsFor(fields))
    .optional()
    .openapi({
      description: `Conditions that apply in addition, as JSON in the form that \`filter.advanced\` of a view has, for example {"combinator":"and","rules":[{"field":"topics","operator":"none","value":["top_spring"],"muted":false}]}. A rule can also be a group with a combinator and rules of its own. Fields: ${fields.join(', ')}. Operators: any and none compare with \`value\`, empty and filled ask whether there is something. The value of words is one text, that of reviewed a number of days, that of confidence can be 0 for "not rated"`,
    });

export const wordsFilter = z.string().optional().meta({
  description: 'Only what has all of these words in its title, or in its note or description',
});

/**
 * Titles with their note or description are searched in the form that the search has prepared, because SQLite cannot ignore
 * accents. Whoever uses this has to call `prepareTexts` before.
 */
export const hasWords = (table: TableName, text: string): Condition => ({
  sql: `EXISTS (SELECT 1 FROM search_texts s WHERE s.workspace_id = ${CURRENT_WORKSPACE}
      AND s.table_name = '${table}' AND s.record_id = t.id
      AND NOT EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(s.text, w.value) = 0))`,
  values: [JSON.stringify(queryWords(text))],
});

export const asksForWords = (conditions: Conditions | undefined): boolean =>
  rulesIn(conditions).some(({ field }) => field === 'words');

/** The two questions that can be asked of a field, see `Fact` in the domain. */
export interface SqlFact {
  has?: (value: Rule['value']) => Condition;
  isFilled?: Condition;
}

export const linkSql = (
  table: 'concepts' | 'questions' | 'boards',
  list: 'topicIds' | 'conceptIds',
) => ({
  has: (value: Rule['value']): Condition =>
    matchesLinks(table, list as 'topicIds', value.map(String), 'any')[0]!,
  isFilled: matchesLinks(table, list as 'topicIds', undefined, 'filled')[0]!,
});

export const valueSql = (column: string): SqlFact => ({ has: (value) => isOneOf(column, value) });

/** What `matchConditions` says in the app. */
export function meetsConditions<F extends string>(
  conditions: Conditions<F> | undefined,
  facts: Record<F, SqlFact>,
): Condition[] {
  if (!conditions) return [];
  const condition = foldConditions<F, Condition>(
    conditions,
    ({ field, operator, value }) => {
      const { has, isFilled } = facts[field];
      const isPositive = operator === 'any' || operator === 'filled';
      const asked = operator === 'any' || operator === 'none' ? has?.(value) : isFilled;
      const { sql, values } = asked ?? { sql: 'false', values: [] };
      return { sql: `(${sql}) IS ${isPositive ? '' : 'NOT '}TRUE`, values };
    },
    (combinator, parts) => ({
      sql: parts.map(({ sql }) => `(${sql})`).join(combinator === 'and' ? ' AND ' : ' OR '),
      values: parts.flatMap(({ values }) => values),
    }),
  );
  return condition ? [condition] : [];
}
