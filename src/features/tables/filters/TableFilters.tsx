import {
  CalendarCheck,
  CalendarPlus,
  CircleDashed,
  Clock,
  FilterX,
  Flag,
  ListFilter,
  Shapes,
  Tags,
  Target,
} from 'lucide-react';
import { useRef } from 'react';
import { useEntities } from '@/data';
import {
  choicesOf,
  countTableConditions,
  EMPTY_TABLE_FILTER,
  isSame,
  NO_TABLE_CONDITIONS,
  onOneLine,
  TYPE_FIELD_ID,
  type Id,
  type TableContext,
  type TableFilter,
} from '@/domain';
import { PRIORITY_CHOICES, RESULT_CHOICES, STATUS_CHOICES, TopicPicker } from '@/features/fields';
import { IS_PRACTICED } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { useLive, type Live } from '@/shared/lib/live';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { DateFilterButton } from '@/shared/ui/DateFilterButton';
import { ChoiceFilter, FilterButton } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { LinkFilter } from '@/shared/ui/LinkFilter';
import { openPopover } from '@/shared/ui/overlays';
import { changeFilter, liveFilter, type OpenTableView } from '../open-view';
import { ConditionEditor } from './ConditionEditor';
import { FieldFilters } from './FieldFilters';

const DATES = [
  { key: 'updated', label: 'Modified', icon: Clock },
  { key: 'created', label: 'Created', icon: CalendarPlus },
  ...(IS_PRACTICED
    ? ([{ key: 'practiced', label: 'Practiced', icon: CalendarCheck }] as const)
    : []),
] as const;

export const isFiltered = ({ filter }: OpenTableView): boolean =>
  !isSame(filter, EMPTY_TABLE_FILTER);

export const clearFilter = (view: OpenTableView): void =>
  changeFilter(view, { ...EMPTY_TABLE_FILTER, rules: undefined });

interface TableFiltersProps {
  view: OpenTableView;
  context: TableContext;
}

/** The buttons for every day, those of all other fields behind “More”, and “Advanced” for and, or and not. Everything that is chosen is stored in the table view at once. */
export function TableFilters({ view, context }: TableFiltersProps) {
  const set = (patch: Partial<TableFilter>) => changeFilter(view, patch);
  const choices = useEntities((state) => state.choices);
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());
  const { active, all } = countTableConditions(view.filter.advanced, context);
  const count = plural(all, 'condition');

  return (
    <>
      <SearchInput
        ref={search}
        value={view.filter.text}
        onValueChange={(text) => set({ text })}
        placeholder="Filter by name"
        aria-label="Filter by name"
        className="w-52 @max-[72rem]:w-40 @max-xl:w-32"
      />
      <TopicFilter view={view} />
      <ChoiceFilter
        icon={Shapes}
        label="Type"
        options={choicesOf(choices.values(), TYPE_FIELD_ID).map(({ id, name, color }) => ({
          value: id,
          label: name,
          tone: color,
        }))}
        value={liveFilter(view, 'typeIds')}
        onChange={(typeIds) => set({ typeIds })}
      />
      <ChoiceFilter
        icon={CircleDashed}
        label="Status"
        options={STATUS_CHOICES}
        value={liveFilter(view, 'statuses')}
        onChange={(statuses) => set({ statuses })}
      />
      <ChoiceFilter
        icon={Flag}
        label="Priority"
        options={PRIORITY_CHOICES}
        value={liveFilter(view, 'priorities')}
        onChange={(priorities) => set({ priorities })}
      />
      {IS_PRACTICED && (
        <ChoiceFilter
          icon={Target}
          label="Last result"
          options={RESULT_CHOICES}
          value={liveFilter(view, 'results')}
          onChange={(results) => set({ results })}
        />
      )}
      <FilterButton
        icon={ListFilter}
        label="Advanced"
        title="Advanced filter with “and”, “or” and “not”"
        // Also when none of them applies, so that nobody forgets those that are switched off.
        summary={all === 0 ? '' : active === all ? count : `${active} of ${count}`}
        onOpen={(anchor) =>
          openPopover(anchor, () => (
            <ConditionEditor
              value={liveFilter(view, 'advanced')}
              onChange={(advanced) => set({ advanced })}
            />
          ))
        }
        onClear={() => set({ advanced: NO_TABLE_CONDITIONS })}
      />
      {DATES.map(({ key, label, icon }) => (
        // Beside the side panel, one row has to be enough. “Advanced” asks for the same dates.
        <span key={key} className={cn(view.filter[key].type === 'any' && '@max-3xl:hidden')}>
          <DateFilterButton
            icon={icon}
            label={label}
            value={liveFilter(view, key)}
            onChange={(dates) => set({ [key]: dates })}
          />
        </span>
      ))}
      <FieldFilters view={view} />
      {isFiltered(view) && (
        <Button
          size="sm"
          variant="ghost"
          icon={FilterX}
          title="Clear filters"
          onClick={() => clearFilter(view)}
        >
          <span className="@max-[72rem]:sr-only">Clear filters</span>
        </Button>
      )}
    </>
  );
}

function TopicFilter({ view }: { view: OpenTableView }) {
  const topics = useEntities((state) => state.topics);
  const chosen = liveFilter(view, 'topicIds');
  const onChange = (topicIds: readonly Id[]) => changeFilter(view, { topicIds });
  return (
    <LinkFilter
      icon={Tags}
      label="Topic"
      value={chosen}
      match={liveFilter(view, 'topicMatch')}
      onChange={onChange}
      onMatchChange={(topicMatch) => changeFilter(view, { topicMatch })}
      onClear={() => changeFilter(view, { topicIds: [], topicMatch: 'any' })}
      // One that was deleted says nothing, so it is not shown either. It comes back with it.
      nameOf={(id) => onOneLine(topics.get(id)?.name ?? '')}
      picker={<LiveTopicPicker value={chosen} onChange={onChange} />}
    />
  );
}

/** The popover stays open for several topics. */
const LiveTopicPicker = ({
  value,
  onChange,
}: {
  value: Live<readonly Id[]>;
  onChange: (ids: readonly Id[]) => void;
}) => <TopicPicker value={useLive(value)} onChange={onChange} canCreate={false} />;
