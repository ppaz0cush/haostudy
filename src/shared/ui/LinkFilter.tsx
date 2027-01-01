import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Id, LinkMatch } from '@/domain';
import { useLive, type Live } from '../lib/live';
import { FilterButton } from './FilterButton';
import { openPopover } from './overlays';
import { RadioGroup } from './RadioGroup';

const MATCHES: readonly { value: LinkMatch; label: string }[] = [
  { value: 'any', label: 'Contains' },
  { value: 'none', label: 'Does not contain' },
  { value: 'empty', label: 'Is empty' },
  { value: 'filled', label: 'Is not empty' },
];

interface LinkFilterProps {
  icon: LucideIcon;
  label: string;
  value: Live<readonly Id[]>;
  match: Live<LinkMatch>;
  onChange: (value: Id[]) => void;
  onMatchChange: (match: LinkMatch) => void;
  /** Takes both back at once. */
  onClear?: () => void;
  /** Empty for what is not to be mentioned. */
  nameOf: (id: Id) => string;
  /** The list to choose from, for example a TopicPicker. */
  picker: ReactNode;
}

/** The filter for a property with any number of values, such as topics. */
export function LinkFilter({
  icon,
  label,
  value,
  match,
  onChange,
  onMatchChange,
  onClear = () => {
    onChange([]);
    onMatchChange('any');
  },
  nameOf,
  picker,
}: LinkFilterProps) {
  const names = useLive(value).map(nameOf).filter(Boolean).join(', ');
  const summary: Record<LinkMatch, string> = {
    any: names,
    none: names && `not ${names}`,
    empty: 'is empty',
    filled: 'is not empty',
  };
  return (
    <FilterButton
      icon={icon}
      label={label}
      summary={summary[useLive(match)]}
      onOpen={(anchor) =>
        openPopover(anchor, () => (
          <Condition label={label} match={match} onMatchChange={onMatchChange}>
            {picker}
          </Condition>
        ))
      }
      onClear={onClear}
    />
  );
}

function Condition({
  label,
  match,
  onMatchChange,
  children,
}: Pick<LinkFilterProps, 'label' | 'match' | 'onMatchChange'> & { children: ReactNode }) {
  const chosen = useLive(match);
  return (
    <div className="flex w-64 flex-col">
      <RadioGroup
        label={`${label} condition`}
        value={chosen}
        options={MATCHES}
        onValueChange={onMatchChange}
        className="grid grid-cols-2 gap-0.5 border-b border-line p-1.5"
        optionClassName="h-6 rounded-md px-2 text-left text-xs text-fg-muted hover:bg-hover hover:text-fg data-checked:bg-active data-checked:font-medium data-checked:text-fg"
      />
      {/* Stays there, so that it does not take the focus when the arrow keys come back to "Contains". */}
      <div hidden={chosen === 'empty' || chosen === 'filled'}>{children}</div>
    </div>
  );
}
