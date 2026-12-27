import { isGroup, NO_CONDITIONS, type Conditions, type Rule, type RuleGroup } from '@/domain';

/** Where a condition is: its place in the list, or that of its group and its place there. Empty for the list itself. */
export type Path = readonly number[];

type Entry<F extends string> = Rule<F> | RuleGroup<F>;

export function ruleAt<F extends string>(
  { rules }: Conditions<F>,
  [index, inner]: Path,
): Rule<F> | undefined {
  const entry = rules[index ?? -1];
  if (!entry || !isGroup(entry)) return entry;
  return entry.rules[inner ?? -1];
}

const replaced = <T extends object>(list: readonly T[], at: number, next: Partial<T> | null): T[] =>
  list.flatMap((item, index) => (index !== at ? [item] : next ? [{ ...item, ...next }] : []));

/** Changes a condition or a group, or removes it. Without its last condition, a group is removed as well. */
export function changeRule<F extends string>(
  conditions: Conditions<F>,
  [index = -1, inner]: Path,
  next: Partial<Rule<F>> | Partial<RuleGroup<F>> | null,
): Conditions<F> {
  const { rules } = conditions;
  const group = rules[index];
  let change = next;
  if (inner !== undefined && group && isGroup(group)) {
    const left = replaced(group.rules, inner, next as Partial<Rule<F>> | null);
    change = left.length > 0 ? { rules: left } : null;
  }
  const changed = replaced<Entry<F>>(rules, index, change);
  // Otherwise the table would look filtered although nothing is left.
  return changed.length > 0 ? { ...conditions, rules: changed } : NO_CONDITIONS;
}

/** Adds something at the end of the list, or of the group at `path`. */
export function addRule<F extends string>(
  conditions: Conditions<F>,
  [index]: Path,
  entry: Entry<F>,
): { conditions: Conditions<F>; path: Path } {
  const { rules } = conditions;
  const group = index === undefined ? undefined : rules[index];
  if (index === undefined || !group || !isGroup(group)) {
    return { conditions: { ...conditions, rules: [...rules, entry] }, path: [rules.length] };
  }
  return {
    conditions: changeRule(conditions, [index], { rules: [...group.rules, entry as Rule<F>] }),
    path: [index, group.rules.length],
  };
}
