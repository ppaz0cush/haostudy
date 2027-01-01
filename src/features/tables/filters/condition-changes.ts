import {
  isRuleGroup,
  NO_TABLE_CONDITIONS,
  type TableConditions,
  type TableRule,
  type TableRuleGroup,
} from '@/domain';

/** Where a condition is: its place in the list, or that of its group and its place there. Empty for the list itself. */
export type Path = readonly number[];

type Entry = TableRule | TableRuleGroup;

export function ruleAt(
  { rules }: TableConditions,
  [index = -1, inner = -1]: Path,
): TableRule | undefined {
  const entry = rules[index];
  return entry && isRuleGroup(entry) ? entry.rules[inner] : entry;
}

const replaced = <T extends object>(list: readonly T[], at: number, next: Partial<T> | null): T[] =>
  list.flatMap((item, index) => (index !== at ? [item] : next ? [{ ...item, ...next }] : []));

/** Changes a condition or a group, or removes it. Without its last condition, a group is removed as well. */
export function changeRule(
  conditions: TableConditions,
  [index = -1, inner]: Path,
  next: Partial<TableRule> | Partial<TableRuleGroup> | null,
): TableConditions {
  const { rules } = conditions;
  const group = rules[index];
  let change = next;
  if (inner !== undefined && group && isRuleGroup(group)) {
    const left = replaced(group.rules, inner, next as Partial<TableRule> | null);
    change = left.length > 0 ? { rules: left } : null;
  }
  const changed = replaced<Entry>(rules, index, change);
  // Otherwise the table would look filtered although nothing is left.
  return changed.length > 0 ? { ...conditions, rules: changed } : NO_TABLE_CONDITIONS;
}

/** Adds something at the end of the list, or of the group at `path`. */
export function addRule(
  conditions: TableConditions,
  [index]: Path,
  entry: Entry,
): { conditions: TableConditions; path: Path } {
  const { rules } = conditions;
  const group = index === undefined ? undefined : rules[index];
  if (index === undefined || !group || !isRuleGroup(group)) {
    return { conditions: { ...conditions, rules: [...rules, entry] }, path: [rules.length] };
  }
  return {
    conditions: changeRule(conditions, [index], { rules: [...group.rules, entry as TableRule] }),
    path: [index, group.rules.length],
  };
}
