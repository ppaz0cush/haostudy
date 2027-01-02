import { useState } from 'react';
import { ANY_DATE, isDay, moveDay, type DateFilter, type TableOperator } from '@/domain';
import { capitalize } from '@/shared/lib/format';
import { cn } from '@/shared/lib/cn';
import { useLive } from '@/shared/lib/live';
import { DatePeriods, describeDates } from '@/shared/ui/DatePeriods';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { changeFilter, liveWholeFilter, type OpenTableView } from '../open-view';
import {
  operatorName,
  useConditionFields,
  valueKind,
  type ConditionField,
} from './condition-fields';
import { ConditionValue, namesOf, useKnown, ValueList, type Known } from './ConditionValue';
import { rulesOfField, withFieldRules, type FieldRule } from './field-rules';
import { OperatorChoice } from './OperatorChoice';
import type { SimpleFilter } from './simple-filter';

/** Every table view has a button for these, in this order. */
const EVERY_DAY = ['topics', 'type', 'status', 'priority', 'result'];
/** These have a place of their own as well: the field for the name, and the buttons for dates. */
const ELSEWHERE = ['words', 'updated', 'created', 'practiced'];
/** Where the button is called otherwise than the column. */
const BUTTONS: Readonly<Record<string, string>> = { topics: 'Topic' };

/** Replaces what is asked of one field. */
const setRules = (view: OpenTableView, field: string, next: readonly FieldRule[]): void =>
  changeFilter(view, withFieldRules(view.live.get().filter, field, next), `field:${field}`);

interface FieldFilterProps {
  view: OpenTableView;
  field: ConditionField;
}

/**
 * The filters for everything that is no date of its own: those for every day, and all others, also for the fields of the user, whether their column is shown or not. Of the others, those that are used
 * stand in the order in which they were.
 */
export function useFieldFilters(view: OpenTableView): {
  everyDay: SimpleFilter[];
  others: SimpleFilter[];
} {
  const fields = useConditionFields();
  const known = useKnown();
  const order = (view.filter.rules ?? []).map(({ field }) => field);
  const toFilter = (field: ConditionField): SimpleFilter => ({
    name: field.name,
    label: BUTTONS[field.name] ?? field.label,
    icon: field.icon,
    isOwn: field.own !== undefined,
    summary: summaryOf(view, field, known),
    open: (anchor) => openFieldFilter(anchor, { view, field }),
    clear: () => setRules(view, field.name, []),
  });
  const isOther = ({ name }: ConditionField) => ![...EVERY_DAY, ...ELSEWHERE].includes(name);
  return {
    // Life has no results.
    everyDay: EVERY_DAY.flatMap((name) => fields.get(name) ?? []).map(toFilter),
    others: [...fields.values()]
      .filter(isOther)
      .map(toFilter)
      .toSorted((a, b) => order.indexOf(a.name) - order.indexOf(b.name)),
  };
}

/** “is more than 5”, “Acme, Globex”, “not New”, “Last 7 days”. */
function summaryOf({ filter }: OpenTableView, field: ConditionField, known: Known): string {
  const rules = rulesOfField(filter, field.name);
  const isPeriod = rules.some(({ operator }) => valueKind(field, operator) !== null);
  if (field.holds === 'date' && isPeriod) return describeDates(datesIn(rules));
  return rules
    .map(({ operator, value }) => {
      const comparison = operatorName(field, operator);
      if (valueKind(field, operator) === null) return comparison;
      if (field.holds !== 'choices') return `${comparison} ${value.join()}`;
      const names = namesOf(field, value, known);
      return names && operator === 'none' ? `not ${names}` : names;
    })
    .filter(Boolean)
    .join(', ');
}

const openFieldFilter = (anchor: PopupAnchor, props: FieldFilterProps): void =>
  openPopover(anchor, (close) =>
    props.field.holds === 'date' ? (
      <DatesOfField {...props} onDone={close} />
    ) : (
      <RuleOfField {...props} onDone={close} />
    ),
  );

const useRulesOf = (view: OpenTableView, { name }: ConditionField): readonly FieldRule[] =>
  rulesOfField(useLive(liveWholeFilter(view)), name);

/** One comparison and its value. It is stored as soon as it says something. */
function RuleOfField({ view, field, onDone }: FieldFilterProps & { onDone: () => void }) {
  const [stored] = useRulesOf(view, field);
  // How it compares, before there is something to compare with. A value is never kept here: it would still be shown after undo.
  // Without anything to compare with, each of them says something already, so none is chosen before he does it.
  const [chosen, setChosen] = useState(field.holds === null ? null : field.operators[0]!);
  const operator = stored?.operator ?? chosen;
  const value = stored?.value ?? [];
  const kind = operator && valueKind(field, operator);
  const change = (next: FieldRule) => {
    setChosen(next.operator);
    const saysSomething = next.value.length > 0 || valueKind(field, next.operator) === null;
    setRules(view, field.name, saysSomething ? [next] : []);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <OperatorChoice
        label={`What to ask of ${field.label}`}
        value={operator}
        options={field.operators.map((one) => ({ value: one, label: operatorName(field, one) }))}
        onChange={(next) => change({ operator: next, value })}
      >
        {operator && kind === 'choices' ? (
          <ValueList
            field={field}
            value={value.map(String)}
            onChange={(next) => change({ operator, value: next })}
          />
        ) : (
          operator &&
          kind && (
            <div className="p-1.5">
              <ConditionValue
                field={field}
                rule={{ operator, value, field: field.name, muted: false }}
                onChange={(next) => change({ operator, value: next })}
                autoFocus
              />
            </div>
          )
        )}
      </OperatorChoice>
    </form>
  );
}

/** From one day to another, both included, is after the day before and before the day after. */
function datesIn(rules: readonly FieldRule[]): DateFilter {
  const valueOf = (operator: TableOperator) =>
    rules.find((rule) => rule.operator === operator)?.value[0];
  const days = valueOf('within');
  if (typeof days === 'number') return { type: 'last', days };
  const [after, before] = [valueOf('after'), valueOf('before')];
  const from = isDay(after) ? moveDay(after, 1) : null;
  const to = isDay(before) ? moveDay(before, -1) : null;
  return from || to ? { type: 'between', from, to } : ANY_DATE;
}

function rulesFor(dates: DateFilter): FieldRule[] {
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
