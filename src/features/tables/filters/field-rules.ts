import type { TableFilter, TableRule } from '@/domain';

/** What a simple filter asks of one field. */
export type FieldRule = Pick<TableRule, 'operator' | 'value'>;

/** These have a list of their own in a filter for “is”. Whatever else is asked of them stands among the rules, like everything about the other fields. */
const LISTS: Readonly<
  Record<string, 'typeIds' | 'statuses' | 'priorities' | 'results' | undefined>
> = {
  type: 'typeIds',
  status: 'statuses',
  priority: 'priorities',
  result: 'results',
};

/** What the filter asks of this field, wherever that stands in it. */
export function rulesOfField(filter: TableFilter, field: string): readonly FieldRule[] {
  const rules = (filter.rules ?? []).filter((rule) => rule.field === field);
  if (field === 'topics') {
    const { topicMatch: operator, topicIds: value } = filter;
    const saysNothing = value.length === 0 && (operator === 'any' || operator === 'none');
    return saysNothing ? rules : [{ operator, value }, ...rules];
  }
  const list = LISTS[field];
  return list && filter[list].length > 0
    ? [{ operator: 'any', value: filter[list] }, ...rules]
    : rules;
}

/** What changes in the filter when this is asked of the field, and nothing else. Its button stays in its place. */
export function withFieldRules(
  filter: TableFilter,
  field: string,
  next: readonly FieldRule[],
): Partial<TableFilter> {
  const [first] = next;
  if (field === 'topics') {
    return {
      topicIds: first?.value.map(String) ?? [],
      topicMatch: (first?.operator ?? 'any') as TableFilter['topicMatch'],
      rules: withRules(filter, field, []),
    };
  }
  const list = LISTS[field];
  if (!list) return { rules: withRules(filter, field, next) };
  const isList = first?.operator === 'any';
  return {
    [list]: isList ? first.value : [],
    rules: withRules(filter, field, isList ? [] : next),
  };
}

function withRules(
  { rules = [] }: TableFilter,
  field: string,
  next: readonly FieldRule[],
): readonly TableRule[] | undefined {
  const at = rules.findIndex((rule) => rule.field === field);
  const others = rules.filter((rule) => rule.field !== field);
  const added = next.map((rule): TableRule => ({ ...rule, field, muted: false }));
  const all = others.toSpliced(at < 0 ? others.length : at, 0, ...added);
  return all.length > 0 ? all : undefined;
}
