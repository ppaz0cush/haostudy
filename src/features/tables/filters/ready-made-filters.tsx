import { CalendarCheck, CalendarPlus, Clock, ListFilter, type LucideIcon } from 'lucide-react';
import { ANY_DATE, countTableConditions, NO_TABLE_CONDITIONS, type TableContext } from '@/domain';
import { IS_PRACTICED } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { describeDates, openDates } from '@/shared/ui/DatePeriods';
import { openPopover } from '@/shared/ui/overlays';
import { changeFilter, liveFilter, type OpenTableView } from '../open-view';
import { ConditionEditor } from './ConditionEditor';
import type { SimpleFilter } from './simple-filter';

type Dates = 'updated' | 'created' | 'practiced';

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

/** “3 conditions”, also when none of them applies, so that nobody forgets those that are switched off. */
function describeConditions({ filter }: OpenTableView, context: TableContext): string {
  const { active, all } = countTableConditions(filter.advanced, context);
  const count = plural(all, 'condition');
  return all === 0 ? '' : active === all ? count : `${active} of ${count}`;
}

/** The buttons for dates that every concept has, and “Advanced”. */
export function useReadyMadeFilters(view: OpenTableView, context: TableContext) {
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
  return { dates, advanced };
}
