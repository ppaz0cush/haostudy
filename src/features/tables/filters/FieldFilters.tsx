import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  ANY_DATE,
  isDay,
  moveDay,
  type DateFilter,
  type TableOperator,
  type TableRule,
} from '@/domain';
import { capitalize } from '@/shared/lib/format';
import { cn } from '@/shared/lib/cn';
import { useLive } from '@/shared/lib/live';
import { DatePeriods, describeDates } from '@/shared/ui/DateFilterButton';
import { FilterButton } from '@/shared/ui/FilterButton';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { RadioGroup } from '@/shared/ui/RadioGroup';
import { changeFilter, liveFilter, type OpenTableView } from '../open-view';
import {
  operatorName,
  useConditionFields,
  valueKind,
  type ConditionField,
} from './condition-fields';
import { ConditionValue, useNamesOf, ValueList } from './ConditionValue';

/** What every table view has a button or a field for. All others are behind “More”. */
const ALWAYS_THERE: ReadonlySet<string> = new Set([
  'words',
  'topics',
  'type',
  'status',
  'priority',
  'result',
  'updated',
  'created',
  'practiced',
]);

type NewRule = Pick<TableRule, 'operator' | 'value'>;

/** Replaces what is asked of one field. Its button stays in its place. */
function setRules(view: OpenTableView, field: string, next: readonly NewRule[]): void {
  const before = view.live.get().filter.rules ?? [];
  const at = before.findIndex((rule) => rule.field === field);
  const others = before.filter((rule) => rule.field !== field);
  const added = next.map((rule): TableRule => ({ ...rule, field, muted: false }));
  const rules = others.toSpliced(at < 0 ? others.length : at, 0, ...added);
  changeFilter(view, { rules: rules.length > 0 ? rules : undefined }, `rules:${field}`);
}

interface FieldFilterProps {
  view: OpenTableView;
  field: ConditionField;
}

/** A button for each other field that the table view asks for, and “More”, which has all of them: also the fields of the user, whether their column is shown or not. */
export function FieldFilters({ view }: { view: OpenTableView }) {
  const fields = [...useConditionFields().values()].filter(({ name }) => !ALWAYS_THERE.has(name));
  const used = new Set((view.filter.rules ?? []).map(({ field }) => field));
  const entriesFor = (anchor: HTMLElement, isOwn: boolean): MenuEntry[] =>
    fields
      .filter(({ own }) => Boolean(own) === isOwn)
      .map((field) => ({
        label: field.label,
        icon: field.icon,
        checked: used.has(field.name),
        onSelect: () => openFieldFilter(anchor, { view, field }),
      }));
  return (
    <>
      <FilterButton
        icon={Plus}
        label="More"
        title="Filter by another field"
        summary=""
        onOpen={(anchor) => {
          const own = entriesFor(anchor, true);
          openMenu(anchor, [
            ...own,
            ...(own.length > 0 ? [{ type: 'separator' as const }] : []),
            ...entriesFor(anchor, false),
          ]);
        }}
        onClear={() => {}}
      />
      {/* Behind “More”, which would move away with its popover otherwise when a button appears. */}
      {[...used].map((name) => {
        // One of a field that was deleted says nothing, and comes back with it.
        const field = fields.find((candidate) => candidate.name === name);
        return field && <FieldFilterButton key={name} view={view} field={field} />;
      })}
    </>
  );
}

function FieldFilterButton({ view, field }: FieldFilterProps) {
  const summary = useSummary(view, field);
  return (
    summary && (
      <FilterButton
        icon={field.icon}
        label={field.label}
        summary={summary}
        onOpen={(anchor) => openFieldFilter(anchor, { view, field })}
        onClear={() => setRules(view, field.name, [])}
      />
    )
  );
}

/** “is more than 5”, “Acme, Globex”, “Last 7 days”. */
function useSummary({ filter }: OpenTableView, field: ConditionField): string {
  const namesOf = useNamesOf(field);
  const rules = (filter.rules ?? []).filter((rule) => rule.field === field.name);
  const [rule] = rules;
  if (!rule) return '';
  const { operator, value } = rule;
  const comparison = operatorName(field, operator);
  if (valueKind(field, operator) === null) return comparison;
  if (field.holds === 'date') return describeDates(datesIn(rules));
  if (field.holds !== 'choices') return `${comparison} ${value.join()}`;
  const names = namesOf(value);
  return names && operator === 'none' ? `not ${names}` : names;
}

const openFieldFilter = (anchor: PopupAnchor, props: FieldFilterProps): void =>
  openPopover(anchor, (close) =>
    props.field.holds === 'date' ? (
      <DatesOfField {...props} onDone={close} />
    ) : (
      <RuleOfField {...props} onDone={close} />
    ),
  );

const useRulesOf = (view: OpenTableView, { name }: ConditionField): readonly TableRule[] =>
  (useLive(liveFilter(view, 'rules')) ?? []).filter((rule) => rule.field === name);

/** One comparison and its value. It is stored as soon as it says something. */
function RuleOfField({ view, field, onDone }: FieldFilterProps & { onDone: () => void }) {
  const [stored] = useRulesOf(view, field);
  const [draft, setDraft] = useState<NewRule>({ operator: field.operators[0]!, value: [] });
  const rule: NewRule = stored ?? draft;
  const kind = valueKind(field, rule.operator);
  const change = (patch: Partial<NewRule>) => {
    const next = { operator: rule.operator, value: rule.value, ...patch };
    setDraft(next);
    const saysSomething = next.value.length > 0 || valueKind(field, next.operator) === null;
    setRules(view, field.name, saysSomething ? [next] : []);
  };
  return (
    <form
      className="w-64"
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <RadioGroup
        label={`What to ask of ${field.label}`}
        value={rule.operator}
        options={field.operators.map((operator) => ({
          value: operator,
          label: capitalize(operatorName(field, operator)),
        }))}
        onValueChange={(operator: TableOperator) => change({ operator })}
        className="grid grid-cols-2 gap-0.5 p-1.5"
        optionClassName="h-6 rounded-md px-2 text-left text-xs text-fg-muted hover:bg-hover hover:text-fg data-checked:bg-active data-checked:font-medium data-checked:text-fg"
      />
      {kind === 'choices' ? (
        <div className="max-h-80 overflow-y-auto border-t border-line">
          <ValueList
            field={field}
            value={rule.value.map(String)}
            onChange={(value) => change({ value })}
          />
        </div>
      ) : (
        kind && (
          <div className="border-t border-line p-1.5">
            <ConditionValue
              field={field}
              rule={{ ...rule, field: field.name, muted: false }}
              onChange={(value) => change({ value })}
              autoFocus
            />
          </div>
        )
      )}
    </form>
  );
}

/** From one day to another, both included, is after the day before and before the day after. */
function datesIn(rules: readonly NewRule[]): DateFilter {
  const valueOf = (operator: TableOperator) =>
    rules.find((rule) => rule.operator === operator)?.value[0];
  const days = valueOf('within');
  if (typeof days === 'number') return { type: 'last', days };
  const [after, before] = [valueOf('after'), valueOf('before')];
  const from = isDay(after) ? moveDay(after, 1) : null;
  const to = isDay(before) ? moveDay(before, -1) : null;
  return from || to ? { type: 'between', from, to } : ANY_DATE;
}

function rulesFor(dates: DateFilter): NewRule[] {
  if (dates.type === 'any') return [];
  if (dates.type === 'last') return [{ operator: 'within', value: [dates.days] }];
  const { from, to } = dates;
  return [
    ...(from ? [{ operator: 'after' as const, value: [moveDay(from, -1)] }] : []),
    ...(to ? [{ operator: 'before' as const, value: [moveDay(to, 1)] }] : []),
  ];
}

/** The same as for “Modified” and “Created”, and whether there is a day at all. */
function DatesOfField({ view, field, onDone }: FieldFilterProps & { onDone: () => void }) {
  const rules = useRulesOf(view, field);
  return (
    <div>
      <DatePeriods
        label={field.label}
        value={datesIn(rules)}
        onChange={(dates) => setRules(view, field.name, rulesFor(dates))}
        onDone={onDone}
      />
      <div className="flex flex-col border-t border-line p-1.5">
        {(['empty', 'filled'] as const).map((operator) => {
          const isChosen = rules.some((rule) => rule.operator === operator);
          return (
            <button
              key={operator}
              type="button"
              aria-pressed={isChosen}
              onClick={() => {
                setRules(view, field.name, [{ operator, value: [] }]);
                onDone();
              }}
              className={cn(
                'flex h-7 items-center rounded-md px-2 text-left hover:bg-hover',
                isChosen && 'bg-active font-medium',
              )}
            >
              {capitalize(operatorName(field, operator))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
