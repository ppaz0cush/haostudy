import { PRIORITIES, STATUSES, type Id } from '../entities/common';
import type { Concept } from '../entities/concept';
import { RATINGS } from '../entities/practice-result';
import type { TableView, TableViewLayout } from '../entities/table-view';
import { ownFieldIn, valueOf } from '../field-values';
import { onOneLine } from '../lines';
import { tableFieldCalled } from './table-fields';
import { forgottenSince, momentOf, resultOf, rulesOf, type TableContext } from './table-filter';

/** Undefined when there is nothing. */
type Key = string | number | undefined;

/** “Level 2” before “Level 10”, and without a difference between capital and small letters. Much faster than `localeCompare` for thousands. */
const names = new Intl.Collator('en', { numeric: true });

const compare = (a: string | number, b: string | number): number =>
  typeof a === 'number' && typeof b === 'number' ? a - b : names.compare(String(a), String(b));

/** What a concept is sorted by in a column. Null for a column that does not exist any more. */
function keysOf(name: string, context: TableContext): ((concept: Concept) => Key) | null {
  const { topics, choices } = context;
  const field = tableFieldCalled(name, context.fields, ownFieldIn(name));
  if (!field?.isColumn) return null;
  const { own } = field;
  if (own) {
    return (concept) => {
      const value = valueOf(concept, own, choices);
      if (typeof value === 'object') return placeOf(value, choices);
      return own.holds === 'date' && value ? Date.parse(String(value)) : value;
    };
  }
  const forgotten = forgottenSince(context.now);
  switch (name) {
    case 'title':
      return ({ title }) => onOneLine(title);
    case 'otherNames':
      return ({ otherNames }) => otherNames.join(', ') || undefined;
    case 'type':
      return ({ typeId }) => choices.get(typeId ?? '')?.order;
    case 'topics':
      return ({ topicIds }) =>
        topicIds.map((id) => topics.get(id)?.name ?? '').join(', ') || undefined;
    case 'status':
      return ({ status }) => STATUSES.indexOf(status);
    case 'priority':
      return ({ priority }) => PRIORITIES.indexOf(priority);
    case 'result':
      return (concept) => {
        const result = resultOf(concept, forgotten);
        return result === 'never' ? undefined : RATINGS.indexOf(result);
      };
    case 'missed':
      return ({ missed }) => missed || undefined;
    case 'usedIn':
      return ({ id }) => context.countOf(id);
    default:
      return (concept) => {
        const moment = momentOf(name, concept);
        return moment === null ? undefined : Date.parse(moment);
      };
  }
}

/** Several choices are compared one after the other, in the order that the choices have. */
const placeOf = (ids: readonly Id[], choices: TableContext['choices']): string =>
  ids
    .map((id) => choices.get(id)?.order ?? 0)
    .toSorted((a, b) => a - b)
    .join(' ');

/** What has nothing in a column comes last, in both directions. Concepts that are equal are in the order of their names. */
export function sortConcepts(
  concepts: readonly Concept[],
  sorting: TableViewLayout['sorting'],
  context: TableContext,
): Concept[] {
  const columns = [...sorting, { id: 'title', desc: false }].flatMap(({ id, desc }) => {
    const keyOf = keysOf(id, context);
    return keyOf ? [{ keyOf, direction: desc ? -1 : 1 }] : [];
  });
  // Each key is made once, and not for every comparison.
  const rows = concepts.map((concept) => ({
    concept,
    keys: columns.map(({ keyOf }) => keyOf(concept)),
  }));
  rows.sort((a, b) => {
    for (const [index, { direction }] of columns.entries()) {
      const [left, right] = [a.keys[index], b.keys[index]];
      if (left === right) continue;
      if (left === undefined) return 1;
      if (right === undefined) return -1;
      const difference = compare(left, right);
      if (difference !== 0) return difference * direction;
    }
    return a.concept.id < b.concept.id ? -1 : 1;
  });
  return rows.map(({ concept }) => concept);
}

const ABOUT_USES: readonly string[] = ['usedIn', 'drawing'];
/** Whether only somebody who knows all texts and drawings can say what is in a table view, and in which order. */
export const asksAboutUses = ({ filter, layout }: Pick<TableView, 'filter' | 'layout'>): boolean =>
  rulesOf(filter).some(({ field, muted }) => !muted && ABOUT_USES.includes(field)) ||
  layout.sorting.some(({ id }) => ABOUT_USES.includes(id));
