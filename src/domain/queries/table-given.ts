import type { Concept } from '../entities/concept';
import type { FieldValue } from '../entities/field';
import type { Id } from '../entities/common';
import type { ConceptDefaults, TableView } from '../entities/table-view';
import { ownFieldIn, valueOf } from '../field-values';
import { tableFieldCalled } from './table-fields';
import { isRuleGroup, type KnownToFilter, type TableFilter, type TableRule } from './table-filter';

/** What a concept gets that is made in a table view: what its filter asks for, else it would not appear there, and for the rest its defaults. Those that were deleted give nothing. */
export function givenInTable(
  { filter, defaults }: Pick<TableView, 'filter' | 'defaults'>,
  known: KnownToFilter,
): ConceptDefaults {
  const asked = givenByFilter(filter, known);
  const { typeId, topicIds = [], status, priority, values = {} } = defaults;
  const topics = topicIds.filter((id) => known.topics.has(id));
  const own = Object.keys(values).flatMap((id) => {
    const field = known.fields.get(id);
    const existing = field && valueOf({ values }, field, known.choices);
    return existing === undefined ? [] : [[id, existing] as const];
  });
  return {
    // Never an empty one: it would replace what every concept starts with.
    ...(status && { status }),
    ...(priority && { priority }),
    ...(typeId && known.choices.has(typeId) && { typeId }),
    ...(topics.length > 0 && { topicIds: topics }),
    ...asked,
    values: { ...Object.fromEntries(own), ...asked.values },
  };
}

/**
 * What a filter asks every concept for, so that a new one appears in the table view in which it is made. Where the filter leaves a choice, such as between two types, nothing is
 * chosen for the user.
 */
export function givenByFilter(filter: TableFilter, known: KnownToFilter): ConceptDefaults {
  const { topicIds, topicMatch, typeIds, statuses, priorities } = filter;
  const asked: Pick<TableRule, 'field' | 'value' | 'operator'>[] = [
    { field: 'topics', operator: topicMatch, value: topicIds },
    { field: 'type', operator: 'any', value: typeIds },
    { field: 'status', operator: 'any', value: statuses },
    { field: 'priority', operator: 'any', value: priorities },
    ...(filter.rules ?? []).filter(({ muted }) => !muted),
    ...rulesForAll(filter, known),
  ];
  const given: { -readonly [K in keyof ConceptDefaults]: ConceptDefaults[K] } = {};
  const values: Record<Id, FieldValue> = {};
  for (const { field: name, operator, value } of asked) {
    const field = tableFieldCalled(name, known.fields, ownFieldIn(name));
    const [only] = value;
    if (only === undefined || value.length > 1) continue;
    if (field?.own) {
      const { id, holds, isMultiple } = field.own;
      if (holds === 'number' && operator === 'equal' && typeof only === 'number') values[id] = only;
      if (holds !== 'choices' || operator !== 'any') continue;
      if (known.choices.get(String(only))?.fieldId !== id) continue;
      const others = isMultiple ? ((values[id] as readonly Id[] | undefined) ?? []) : [];
      values[id] = [...new Set([...others, String(only)])];
      continue;
    }
    if (operator !== 'any') continue;
    const id = String(only);
    if (name === 'topics' && known.topics.has(id)) {
      given.topicIds = [...new Set([...(given.topicIds ?? []), id])];
    }
    if (name === 'type' && known.choices.has(id)) given.typeId = id;
    if (name === 'status') given.status = id as Concept['status'];
    if (name === 'priority') given.priority = id as Concept['priority'];
  }
  return { ...given, ...(Object.keys(values).length > 0 && { values }) };
}

/** The rules of the advanced filter that everything has to meet: all of them, or the only one. */
function rulesForAll({ advanced }: TableFilter, { fields }: KnownToFilter): TableRule[] {
  const isMeant = ({ muted, field }: TableRule) =>
    !muted && tableFieldCalled(field, fields, ownFieldIn(field)) !== undefined;
  const parts = advanced.rules.flatMap((part) => {
    const rules = (isRuleGroup(part) ? part.rules : [part]).filter(isMeant);
    if (rules.length === 0) return [];
    const isForAll =
      !isRuleGroup(part) || (!part.negated && (part.combinator === 'and' || rules.length === 1));
    return [isForAll ? rules : []];
  });
  return advanced.combinator === 'and' || parts.length === 1 ? parts.flat() : [];
}
