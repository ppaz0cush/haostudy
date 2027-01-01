import { Eye, EyeOff, Plus, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import {
  isRuleGroup,
  MOST_CONDITIONS,
  type Combinator,
  type TableConditions,
  type TableOperator,
  type TableRule,
  type TableRuleGroup,
} from '@/domain';
import { cn } from '@/shared/lib/cn';
import { useLive, type Live } from '@/shared/lib/live';
import { Button, IconButton } from '@/shared/ui/Button';
import { addRule, changeRule, type Path } from './condition-changes';
import { operatorName, useConditionFields, valueKind } from './condition-fields';
import { ConditionValue } from './ConditionValue';

interface ConditionEditorProps {
  value: Live<TableConditions>;
  onChange: (conditions: TableConditions) => void;
}

const SELECT =
  'h-7 min-w-0 rounded-md border border-line-strong bg-raised px-1.5 text-fg outline-none focus:border-accent';

export function ConditionEditor({ value, onChange }: ConditionEditorProps) {
  const conditions = useLive(value);
  const { combinator, rules } = conditions;
  const fields = useConditionFields();
  /** The condition that was just added, where the keyboard goes on. */
  const [added, setAdded] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const count = rules.reduce((sum, rule) => sum + (isRuleGroup(rule) ? rule.rules.length : 1), 0);
  const isFull = count >= MOST_CONDITIONS;

  // Every change starts from what is there by then, because the editor stays open for many of them.
  const change = (path: Path, next: Partial<TableRule> | Partial<TableRuleGroup> | null) => {
    onChange(changeRule(value.get(), path, next));
    if (next) return;
    setAdded(null);
    addButton.current?.focus();
  };
  const begin = (field: string): Pick<TableRule, 'field' | 'operator' | 'value'> => ({
    field,
    operator: fields.get(field)!.operators[0]!,
    value: [],
  });
  const add = (path: Path, withGroup = false) => {
    const rule: TableRule = { ...begin([...fields.keys()][0]!), muted: false };
    const result = addRule(
      value.get(),
      path,
      withGroup ? { combinator: 'or', negated: false, rules: [rule] } : rule,
    );
    onChange(result.conditions);
    setAdded([...result.path, ...(withGroup ? [0] : [])].join());
  };

  const renderRule = (rule: TableRule, path: Path) => {
    const field = fields.get(rule.field);
    return (
      <div
        role="group"
        aria-label={`Condition ${path.map((index) => index + 1).join('.')}`}
        className={cn(
          'grid min-w-0 flex-1 grid-cols-[8rem_9rem_minmax(0,1fr)_auto_auto] items-center gap-1.5',
          rule.muted && '*:not-[button]:opacity-50',
        )}
      >
        <select
          aria-label="Field"
          autoFocus={added === path.join()}
          value={rule.field}
          // What was chosen belongs to the field before.
          onChange={({ target }) => change(path, begin(target.value))}
          className={SELECT}
        >
          {!field && <option value={rule.field}>Deleted field</option>}
          {[...fields.values()].map(({ name, label }) => (
            <option key={name} value={name}>
              {label}
            </option>
          ))}
        </select>
        {field ? (
          <>
            <select
              aria-label="Comparison"
              value={rule.operator}
              onChange={({ target }) => {
                const operator = target.value as TableOperator;
                const isSameKind = valueKind(field, operator) === valueKind(field, rule.operator);
                change(path, { operator, ...(!isSameKind && { value: [] }) });
              }}
              className={SELECT}
            >
              {field.operators.map((operator) => (
                <option key={operator} value={operator}>
                  {operatorName(field, operator)}
                </option>
              ))}
            </select>
            <div className="min-w-0">
              <ConditionValue
                field={field}
                rule={rule}
                onChange={(next) => change(path, { value: next })}
              />
            </div>
          </>
        ) : (
          <span className="col-span-2 text-xs text-fg-faint">It says nothing any more</span>
        )}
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

  const renderGroup = (group: TableRuleGroup, index: number) => (
    <div
      role="group"
      aria-label={`Group ${index + 1}`}
      className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg border border-line bg-hover p-2"
    >
      <select
        aria-label="What the group asks"
        value={group.negated ? 'not' : 'yes'}
        onChange={({ target }) => change([index], { negated: target.value === 'not' })}
        className={cn(SELECT, 'self-start')}
      >
        <option value="yes">This is true</option>
        <option value="not">This is not true</option>
      </select>
      {group.rules.map((inner, innerIndex) => (
        <Joined
          key={innerIndex}
          index={innerIndex}
          combinator={group.combinator}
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
  );

  return (
    <div className="max-h-[min(36rem,var(--available-height,36rem))] w-168 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3">
      <p className="mb-2 text-xs text-fg-faint">
        {rules.length === 0
          ? 'Combine conditions with “and”, “or” and “not”. They apply in addition to the other filters.'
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
            {isRuleGroup(rule) ? renderGroup(rule, index) : renderRule(rule, [index])}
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
          onChange={({ target }) => onChange(target.value as Combinator)}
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
