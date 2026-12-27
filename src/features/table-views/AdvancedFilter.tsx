import { ListFilter } from 'lucide-react';
import { countConditions, NO_CONDITIONS, type Conditions } from '@/domain';
import { plural } from '@/shared/lib/format';
import { useLive, type Live } from '@/shared/lib/live';
import { FilterButton } from '@/shared/ui/FilterButton';
import { openPopover } from '@/shared/ui/overlays';
import { ConditionEditor, type ConditionFieldChoice } from './ConditionEditor';

export type { ConditionFieldChoice };

interface AdvancedFilterProps<F extends string> {
  fields: readonly ConditionFieldChoice<F>[];
  value: Live<Conditions<F>>;
  onChange: (conditions: Conditions<F>) => void;
}

/** Conditions that are joined by "and" and "or". They apply in addition to the filters beside it. */
export function AdvancedFilter<F extends string>({
  fields,
  value,
  onChange,
}: AdvancedFilterProps<F>) {
  const { active, all } = countConditions(useLive(value));
  const count = plural(all, 'condition');
  return (
    <FilterButton
      icon={ListFilter}
      label="Advanced"
      title="Advanced filter with “and” and “or”"
      // Also when none of them applies, so that nobody forgets those that are switched off.
      summary={all === 0 ? '' : active === all ? count : `${active} of ${count}`}
      onOpen={(anchor) =>
        openPopover(anchor, () => (
          <ConditionEditor fields={fields} value={value} onChange={onChange} />
        ))
      }
      onClear={() => onChange(NO_CONDITIONS)}
    />
  );
}
