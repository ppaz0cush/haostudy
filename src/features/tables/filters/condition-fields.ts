import { useEntities } from '@/data';
import { tableFields, type TableField, type TableOperator } from '@/domain';
import { useFacts } from '@/features/fields';
import { IS_PRACTICED } from '@/shared/config/space';

/** How the value of a condition is chosen. */
export type ValueKind = 'choices' | 'text' | 'number' | 'day' | 'days' | null;

export interface ConditionField extends TableField {
  label: string;
}

/** What is no column, so that it has no name elsewhere. */
const NAMES: Readonly<Record<string, string>> = {
  words: 'Name',
  document: 'Page',
  drawing: 'Knowledge graph',
  connectedTo: 'Connected to',
};

const OPERATORS: Readonly<Record<TableOperator, string>> = {
  any: 'is',
  none: 'is not',
  empty: 'is empty',
  filled: 'is not empty',
  equal: 'is equal to',
  more: 'is more than',
  less: 'is less than',
  before: 'is before',
  after: 'is after',
  within: 'is in the last',
};
const OF_TEXT: Partial<typeof OPERATORS> = { any: 'contains', none: 'does not contain' };
const OF_PRESENCE: Partial<typeof OPERATORS> = { empty: 'is missing', filled: 'is there' };

export const operatorName = (
  { holds }: Pick<TableField, 'holds'>,
  operator: TableOperator,
): string =>
  (holds === 'text' ? OF_TEXT : holds === null ? OF_PRESENCE : {})[operator] ?? OPERATORS[operator];

export function valueKind({ holds }: TableField, operator: TableOperator): ValueKind {
  if (operator === 'empty' || operator === 'filled') return null;
  if (operator === 'within') return 'days';
  return holds === 'date' ? 'day' : holds;
}

/** Everything that a condition can ask for, in the order of the list: also what no column shows, and the fields of the user. */
export function useConditionFields(): ReadonlyMap<string, ConditionField> {
  const fields = useEntities((state) => state.fields);
  const labels = new Map(useFacts().map(({ name, label }) => [name, label]));
  return new Map(
    tableFields(fields.values(), IS_PRACTICED).flatMap((field) => {
      const label = labels.get(field.name) ?? NAMES[field.name];
      return label && field.operators.length > 0 ? [[field.name, { ...field, label }]] : [];
    }),
  );
}
