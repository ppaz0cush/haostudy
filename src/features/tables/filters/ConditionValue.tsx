import { useEntities } from '@/data';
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
}

/** What a condition compares with. */
export function ConditionValue({
  field,
  rule: { operator, value },
  onChange,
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
          value={String(first ?? '')}
          onChange={({ target }) => onChange(target.value === '' ? [] : [target.value])}
        />
      );
    case 'day':
      return (
        <Input
          aria-label="Value"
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

function ChosenValues({
  field: { name, own },
  value,
  onChange,
}: {
  field: TableField;
  value: readonly string[];
  onChange: (value: readonly string[]) => void;
}) {
  const choices = useEntities((state) => state.choices);
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  const options =
    READY_MADE[name] ??
    choicesOf(choices.values(), own?.id ?? TYPE_FIELD_ID).map((choice) => ({
      value: choice.id,
      label: choice.name,
      tone: choice.color,
    }));
  const nameOf = (id: Id): string | undefined =>
    name === 'topics'
      ? topics.get(id)?.name
      : name === 'connectedTo'
        ? concepts.get(id)?.title
        : options.find((option) => option.value === id)?.label;
  // What was deleted says nothing, so it is not shown either. It comes back with it.
  const summary = value
    .flatMap((id) => nameOf(id) ?? [])
    .map(onOneLine)
    .join(', ');
  return (
    <NestedPopover
      label={`Value: ${summary || 'nothing chosen'}`}
      className="flex h-7 w-full items-center rounded-md border border-line-strong bg-raised px-2 text-left hover:bg-hover"
      content={
        name === 'topics' ? (
          <TopicPicker value={value} onChange={onChange} canCreate={false} />
        ) : name === 'connectedTo' ? (
          <OptionPicker
            label="Concepts"
            placeholder="Find a concept…"
            options={[...concepts.values()].map(({ id, title }) => ({ value: id, label: title }))}
            value={value}
            onChange={onChange}
          />
        ) : (
          <ChoiceList options={options} value={value} onChange={onChange} />
        )
      }
    >
      <span title={summary} className={cn('truncate', !summary && 'text-fg-faint')}>
        {summary || 'Choose…'}
      </span>
    </NestedPopover>
  );
}
