import { Eye, EyeOff, Plus, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import {
  countConditions,
  isGroup,
  MOST_CONDITIONS,
  type Combinator,
  type Conditions,
  type LinkMatch,
  type Rule,
  type RuleGroup,
} from '@/domain';
import { cn } from '@/shared/lib/cn';
import { useLive, type Live } from '@/shared/lib/live';
import { Button, IconButton } from '@/shared/ui/Button';
import type { Choice } from '@/shared/ui/choices';
import { ChoiceList } from '@/shared/ui/FilterButton';
import { Input } from '@/shared/ui/Input';
import { NestedPopover } from '@/shared/ui/NestedPopover';
import { addRule, changeRule, ruleAt, type Path } from './condition-changes';

type Value = Rule['value'];

/** How the values of a field are chosen. */
type ValueInput =
  | { kind: 'text'; placeholder: string }
  | { kind: 'one'; choices: readonly Choice<number>[] }
  | { kind: 'several'; choices: readonly Choice<string | number>[] }
  | {
      kind: 'links';
      nameOf: (id: string) => string;
      renderPicker: (
        value: Live<readonly string[]>,
        onChange: (ids: string[]) => void,
      ) => ReactNode;
    };

export interface ConditionFieldChoice {
  label: string;
  /** In the order of the list. The first one is chosen at the beginning. */
  operators: readonly { value: LinkMatch; label: string }[];
  input?: ValueInput;
}

/** In the order of the list. The compiler asks for each field that a filter knows. */
export type ConditionFields<F extends string> = Readonly<Record<F, ConditionFieldChoice>>;

interface ConditionEditorProps<F extends string> {
  fields: ConditionFields<F>;
  value: Live<Conditions<F>>;
  onChange: (conditions: Conditions<F>) => void;
}

const SELECT =
  'h-7 min-w-0 rounded-md border border-line-strong bg-raised px-1.5 text-fg outline-none focus:border-accent';
const NO_VALUE: Value = [];

const needsValue = (operator: LinkMatch) => operator === 'any' || operator === 'none';

export function ConditionEditor<F extends string>({
  fields,
  value,
  onChange,
}: ConditionEditorProps<F>) {
  const conditions = useLive(value);
  const { combinator, rules } = conditions;
  const names = Object.keys(fields) as F[];
  /** The condition that was just added, where the keyboard goes on. */
  const [added, setAdded] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const isFull = countConditions(conditions).all >= MOST_CONDITIONS;

  // Every change starts from what is there by then, because the editor stays open for many of them.
  const change = (path: Path, next: Partial<Rule<F>> | Partial<RuleGroup<F>> | null) => {
    onChange(changeRule(value.get(), path, next));
    if (next) return;
    setAdded(null);
    addButton.current?.focus();
  };
  const add = (path: Path, withGroup = false) => {
    const field = names[0]!;
    const rule: Rule<F> = {
      field,
      operator: fields[field].operators[0]!.value,
      value: [],
      muted: false,
    };
    const result = addRule(
      value.get(),
      path,
      withGroup ? { combinator: 'or', rules: [rule] } : rule,
    );
    onChange(result.conditions);
    setAdded([...result.path, ...(withGroup ? [0] : [])].join());
  };

  const renderRule = (rule: Rule<F>, path: Path) => {
    const position = path.map((index) => index + 1).join('.');
    // A view can come from a version that knows more.
    const choice = fields[rule.field] as ConditionFieldChoice | undefined;
    return (
      <div
        role="group"
        aria-label={`Condition ${position}`}
        className={cn(
          'grid min-w-0 flex-1 grid-cols-[7rem_9rem_minmax(0,1fr)_auto_auto] items-center gap-1.5',
          rule.muted && '*:not-[button]:opacity-50',
        )}
      >
        <select
          aria-label="Field"
          autoFocus={added === path.join()}
          value={rule.field}
          onChange={(event) => {
            const field = event.target.value as F;
            // What was chosen belongs to the field before.
            change(path, { field, operator: fields[field].operators[0]!.value, value: [] });
          }}
          className={SELECT}
        >
          {names.map((name) => (
            <option key={name} value={name}>
              {fields[name].label}
            </option>
          ))}
        </select>
        <select
          aria-label="Comparison"
          value={rule.operator}
          onChange={(event) => change(path, { operator: event.target.value as LinkMatch })}
          className={SELECT}
        >
          {choice?.operators.map((operator) => (
            <option key={operator.value} value={operator.value}>
              {operator.label}
            </option>
          ))}
        </select>
        <div className="min-w-0">
          {choice?.input && needsValue(rule.operator) && (
            <ValueField
              input={choice.input}
              value={rule.value}
              live={{
                get: () => (ruleAt(value.get(), path)?.value ?? NO_VALUE) as string[],
                subscribe: value.subscribe,
              }}
              onChange={(next) => change(path, { value: next })}
            />
          )}
        </div>
        <IconButton
          icon={rule.muted ? EyeOff : Eye}
          size="sm"
          label={rule.muted ? 'Use this condition again' : 'Switch off for now'}
          onClick={() => change(path, { muted: !rule.muted })}
        />
        <IconButton
          icon={X}
          size="sm"
          label="Remove this condition"
          onClick={() => change(path, null)}
        />
      </div>
    );
  };

  return (
    <div className="max-h-[min(36rem,var(--available-height,36rem))] w-160 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3">
      <p className="mb-2 text-xs text-fg-faint">
        {rules.length === 0
          ? 'Combine conditions with “and” and “or”. They apply in addition to the other filters.'
          : 'In addition to the other filters'}
      </p>
      <div className="flex flex-col gap-1.5">
        {rules.map((rule, index) => (
          <Joined
            // Every field shows what is stored, so the position is enough.
            key={index}
            index={index}
            combinator={combinator}
            onChange={(next) => onChange({ ...value.get(), combinator: next })}
          >
            {isGroup(rule) ? (
              <div
                role="group"
                aria-label={`Group ${index + 1}`}
                className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg border border-line bg-hover p-2"
              >
                {rule.rules.map((inner, innerIndex) => (
                  <Joined
                    key={innerIndex}
                    index={innerIndex}
                    combinator={rule.combinator}
                    onChange={(next) => change([index], { combinator: next })}
                  >
                    {renderRule(inner, [index, innerIndex])}
                  </Joined>
                ))}
                <div className="flex justify-between">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Plus}
                    disabled={isFull}
                    onClick={() => add([index])}
                  >
                    Condition in this group
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => change([index], null)}>
                    Remove group
                  </Button>
                </div>
              </div>
            ) : (
              renderRule(rule, [index])
            )}
          </Joined>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <Button ref={addButton} size="sm" icon={Plus} disabled={isFull} onClick={() => add([])}>
          Condition
        </Button>
        <Button size="sm" icon={Plus} disabled={isFull} onClick={() => add([], true)}>
          Group
        </Button>
        {isFull && (
          <span className="text-xs text-fg-faint">{MOST_CONDITIONS} conditions are the most</span>
        )}
      </div>
    </div>
  );
}

/** A condition with the word in front of it. The word is the same between all of a group, so it is only chosen once. */
function Joined({
  index,
  combinator,
  onChange,
  children,
}: {
  index: number;
  combinator: Combinator;
  onChange: (combinator: Combinator) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-1.5">
      {index === 1 ? (
        <select
          aria-label="Join with"
          value={combinator}
          onChange={(event) => onChange(event.target.value as Combinator)}
          className={cn(SELECT, 'w-15 shrink-0')}
        >
          <option value="and">and</option>
          <option value="or">or</option>
        </select>
      ) : (
        <span className="flex h-7 w-15 shrink-0 items-center px-2 text-fg-muted">
          {index === 0 ? 'Where' : combinator}
        </span>
      )}
      {children}
    </div>
  );
}

function ValueField({
  input,
  value,
  live,
  onChange,
}: {
  input: ValueInput;
  value: Value;
  live: Live<readonly string[]>;
  onChange: (value: Value) => void;
}) {
  if (input.kind === 'text') {
    return (
      <Input
        aria-label="Value"
        placeholder={input.placeholder}
        value={String(value[0] ?? '')}
        onChange={({ target }) => onChange(target.value === '' ? [] : [target.value])}
      />
    );
  }
  if (input.kind === 'one') {
    return (
      <select
        aria-label="Value"
        value={value[0] ?? ''}
        onChange={({ target }) => onChange(target.value === '' ? [] : [Number(target.value)])}
        className={cn(SELECT, 'w-full')}
      >
        <option value="">Choose…</option>
        {input.choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    );
  }
  const names =
    input.kind === 'links'
      ? value.map((id) => input.nameOf(String(id)))
      : input.choices.filter((choice) => value.includes(choice.value)).map(({ label }) => label);
  const summary = names.join(', ');
  return (
    <NestedPopover
      label={`Value: ${summary || 'nothing chosen'}`}
      className="flex h-7 w-full items-center rounded-md border border-line-strong bg-raised px-2 text-left hover:bg-hover"
      content={
        input.kind === 'links' ? (
          input.renderPicker(live, onChange)
        ) : (
          <ChoiceList options={input.choices} value={value} onChange={onChange} />
        )
      }
    >
      <span title={summary} className={cn('truncate', !summary && 'text-fg-faint')}>
        {summary || 'Choose…'}
      </span>
    </NestedPopover>
  );
}
