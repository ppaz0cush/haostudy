import {
  CalendarCheck,
  CalendarPlus,
  CircleDashed,
  Clock,
  Flag,
  ListFilter,
  Shapes,
  Tags,
  Target,
  type LucideIcon,
} from 'lucide-react';
import { useEntities } from '@/data';
import {
  ANY_DATE,
  choicesOf,
  countTableConditions,
  NO_TABLE_CONDITIONS,
  onOneLine,
  TYPE_FIELD_ID,
  type TableContext,
  type TableFilter,
} from '@/domain';
import { PRIORITY_CHOICES, RESULT_CHOICES, STATUS_CHOICES } from '@/features/fields';
import { IS_PRACTICED } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import type { Live } from '@/shared/lib/live';
import type { Choice } from '@/shared/ui/choices';
import { describeDates, openDates } from '@/shared/ui/DatePeriods';
import { openChoiceList } from '@/shared/ui/FilterButton';
import { openPopover } from '@/shared/ui/overlays';
import { changeFilter, liveFilter, type OpenTableView } from '../open-view';
import { ConditionEditor } from './ConditionEditor';
import { namesOf, useKnown } from './ConditionValue';
import type { SimpleFilter } from './simple-filter';
import { TopicsFilter } from './TopicsFilter';

type Lists = 'typeIds' | 'statuses' | 'priorities' | 'results';
type Dates = 'updated' | 'created' | 'practiced';

/** One of the properties of a filter that is a list of fixed values. */
function choiceFilter<K extends Lists>(
  view: OpenTableView,
  key: K,
  look: { label: string; icon: LucideIcon },
  options: readonly Choice<TableFilter[K][number]>[],
): SimpleFilter {
  const chosen: readonly string[] = view.filter[key];
  const set = (values: readonly TableFilter[K][number][]) => changeFilter(view, { [key]: values });
  return {
    ...look,
    name: key,
    summary: options
      .filter(({ value }) => chosen.includes(value))
      .map(({ label }) => onOneLine(label))
      .join(', '),
    open: (anchor) =>
      openChoiceList<TableFilter[K][number]>(anchor, {
        options,
        value: liveFilter(view, key) as Live<readonly TableFilter[K][number][]>,
        onChange: set,
      }),
    clear: () => set([]),
  };
}

const dateFilter = (
  view: OpenTableView,
  key: Dates,
  look: { label: string; icon: LucideIcon },
): SimpleFilter => ({
  ...look,
  name: key,
  summary: describeDates(view.filter[key]),
  open: (anchor) =>
    openDates(anchor, {
      label: look.label,
      value: liveFilter(view, key),
      onChange: (dates) => changeFilter(view, { [key]: dates }),
    }),
  clear: () => changeFilter(view, { [key]: ANY_DATE }),
});

function useTopicFilter(view: OpenTableView): SimpleFilter {
  const { topicIds, topicMatch } = view.filter;
  const names = namesOf({ name: 'topics' }, topicIds, useKnown());
  return {
    name: 'topics',
    label: 'Topic',
    icon: Tags,
    summary: {
      any: names,
      none: names && `not ${names}`,
      empty: 'is empty',
      filled: 'is not empty',
    }[topicMatch],
    open: (anchor) => openPopover(anchor, () => <TopicsFilter view={view} />),
    clear: () => changeFilter(view, { topicIds: [], topicMatch: 'any' }),
  };
}

/** “3 conditions”, also when none of them applies, so that nobody forgets those that are switched off. */
function describeConditions({ filter }: OpenTableView, context: TableContext): string {
  const { active, all } = countTableConditions(filter.advanced, context);
  const count = plural(all, 'condition');
  return all === 0 ? '' : active === all ? count : `${active} of ${count}`;
}

/** Those that every table view has a button for: the ones for every day, dates, and “Advanced”. */
export function useReadyMadeFilters(view: OpenTableView, context: TableContext) {
  const choices = useEntities((state) => state.choices);
  const types = choicesOf(choices.values(), TYPE_FIELD_ID);
  const everyDay: SimpleFilter[] = [
    useTopicFilter(view),
    choiceFilter(
      view,
      'typeIds',
      { label: 'Type', icon: Shapes },
      types.map(({ id, name, color }) => ({ value: id, label: name, tone: color })),
    ),
    choiceFilter(view, 'statuses', { label: 'Status', icon: CircleDashed }, STATUS_CHOICES),
    choiceFilter(view, 'priorities', { label: 'Priority', icon: Flag }, PRIORITY_CHOICES),
    ...(IS_PRACTICED
      ? [choiceFilter(view, 'results', { label: 'Last result', icon: Target }, RESULT_CHOICES)]
      : []),
  ];
  const dates = [
    dateFilter(view, 'updated', { label: 'Modified', icon: Clock }),
    dateFilter(view, 'created', { label: 'Created', icon: CalendarPlus }),
    ...(IS_PRACTICED
      ? [dateFilter(view, 'practiced', { label: 'Practiced', icon: CalendarCheck })]
      : []),
  ];
  const advanced: SimpleFilter = {
    name: 'advanced',
    label: 'Advanced',
    icon: ListFilter,
    title: 'Advanced filter with “and”, “or” and “not”',
    summary: describeConditions(view, context),
    open: (anchor) =>
      openPopover(anchor, () => (
        <ConditionEditor
          value={liveFilter(view, 'advanced')}
          onChange={(conditions) => changeFilter(view, { advanced: conditions })}
        />
      )),
    clear: () => changeFilter(view, { advanced: NO_TABLE_CONDITIONS }),
  };
  return { everyDay, dates, advanced };
}
