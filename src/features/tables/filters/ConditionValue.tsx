import { useEntities, type EntityState } from '@/data';
import {
  choicesOf,
  onOneLine,
  TYPE_FIELD_ID,
  type Id,
  type TableField,
  type TableRule,
} from '@/domain';
import { PRIORITY_CHOICES, RESULT_CHOICES, STATUS_CHOICES, TopicPicker } from '@/features/fields';
import { cn } from '@/shared/lib/cn';
import type { Choice } from '@/shared/ui/choices';
import { ChoiceList } from '@/shared/ui/FilterButton';
import { Input } from '@/shared/ui/Input';
import { NestedPopover } from '@/shared/ui/NestedPopover';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { valueKind } from './condition-fields';

type Value = TableRule['value'];

interface ConditionValueProps {
  field: TableField;
  rule: TableRule;
  onChange: (value: Value) => void;
  /** Where it is the only thing to write in. */
  autoFocus?: boolean;
}

/** What a condition compares with. */
export function ConditionValue({
  field,
  rule: { operator, value },
  onChange,
  autoFocus,
}: ConditionValueProps) {
  const kind = valueKind(field, operator);
  const [first] = value;
  switch (kind) {
    case null:
      return null;
    case 'choices':
      return <ChosenValues field={field} value={value.map(String)} onChange={onChange} />;
    case 'text':
      return (
        <Input
          aria-label="Value"
          autoFocus={autoFocus}
          value={String(first ?? '')}
          onChange={({ target }) => onChange(target.value === '' ? [] : [target.value])}
        />
      );
    case 'day':
      return (
        <Input
          aria-label="Value"
          autoFocus={autoFocus}
          type="date"
          max="9999-12-31"
          value={String(first ?? '')}
          onChange={({ target }) => onChange(target.value === '' ? [] : [target.value])}
        />
      );
    case 'number':
    case 'days':
      return (
        <label className="flex items-center gap-1.5">
          <Input
            aria-label="Value"
            autoFocus={autoFocus}
            type="number"
            step={kind === 'days' ? 1 : 'any'}
            min={kind === 'days' ? 1 : undefined}
            value={first ?? ''}
            onChange={({ target }) => onChange(target.value === '' ? [] : [Number(target.value)])}
          />
          {kind === 'days' && <span className="text-fg-muted">days</span>}
        </label>
      );
  }
}

const READY_MADE: Readonly<Record<string, readonly Choice<string>[]>> = {
  status: STATUS_CHOICES,
  priority: PRIORITY_CHOICES,
  result: RESULT_CHOICES,
};

export type Known = Pick<EntityState, 'choices' | 'topics' | 'concepts'>;

/** The names of values, in one line. What was deleted says nothing, so it is not in it either. It comes back with it. */
export function namesOf(
  { name, own }: Pick<TableField, 'name' | 'own'>,
  ids: readonly (string | number)[],
  { choices, topics, concepts }: Known,
): string {
  const nameOf = (id: Id): string | undefined => {
    if (name === 'topics') return topics.get(id)?.name;
    if (name === 'connectedTo') return concepts.get(id)?.title;
    if (READY_MADE[name]) return READY_MADE[name].find(({ value }) => value === id)?.label;
    const choice = choices.get(id);
    return choice?.fieldId === (own?.id ?? TYPE_FIELD_ID) ? choice.name : undefined;
  };
  return ids
    .flatMap((id) => nameOf(String(id)) ?? [])
    .map(onOneLine)
    .join(', ');
}

export function useKnown(): Known {
  const choices = useEntities((state) => state.choices);
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  return { choices, topics, concepts };
}

interface ValuesProps {
  field: TableField;
  value: readonly string[];
  onChange: (value: readonly string[]) => void;
}

/** Everything that can be chosen, for a popover. */
export function ValueList({ field: { name, own }, value, onChange }: ValuesProps) {
  const choices = useEntities((state) => state.choices);
  const concepts = useEntities((state) => state.concepts);
  if (name === 'topics') {
    return <TopicPicker value={value} onChange={onChange} canCreate={false} />;
  }
  if (name === 'connectedTo') {
    return (
      <OptionPicker
        label="Concepts"
        placeholder="Find a concept…"
        options={[...concepts.values()].map(({ id, title, otherNames }) => ({
          value: id,
          label: title,
          otherNames,
        }))}
        value={value}
        onChange={onChange}
      />
    );
  }
  const options =
    READY_MADE[name] ??
    choicesOf(choices.values(), own?.id ?? TYPE_FIELD_ID).map((choice) => ({
      value: choice.id,
      label: choice.name,
      tone: choice.color,
    }));
  // The others scroll themselves, below the field in which he looks for something.
  return (
    <div className="max-h-80 overflow-y-auto">
      <ChoiceList options={options} value={value} onChange={onChange} />
    </div>
  );
}

function ChosenValues(props: ValuesProps) {
  const summary = namesOf(props.field, props.value, useKnown());
  return (
    <NestedPopover
      label={`Value: ${summary || 'nothing chosen'}`}
      className="flex h-7 w-full items-center rounded-md border border-line-strong bg-raised px-2 text-left hover:bg-hover"
      content={<ValueList {...props} />}
    >
      <span title={summary} className={cn('truncate', !summary && 'text-fg-faint')}>
        {summary || 'Choose…'}
      </span>
    </NestedPopover>
  );
}
