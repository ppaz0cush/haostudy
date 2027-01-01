import { ScanText } from 'lucide-react';
import { useMatch } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { setEditing, useIsEditing, useReader } from './reading-view';

const MODES = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
] as const;

/** Whether a text has the whole page and nothing should be around it. */
export function useIsAlone(): boolean {
  const isOn = useReader((state) => state.onlySection);
  const isPage = useMatch('/concepts/:id') !== null;
  return isOn && isPage;
}

/** The two choices for every text: whether it can be changed, and whether anything is around the chosen section. */
export function Modes({ onSwitchAlone }: { onSwitchAlone: () => void }) {
  const isEditing = useIsEditing();
  const isAlone = useReader((state) => state.onlySection);
  return (
    <>
      <Segmented
        label="Mode"
        value={isEditing ? 'edit' : 'view'}
        options={MODES}
        onValueChange={(value) => setEditing(value === 'edit')}
      />
      <Button
        variant="ghost"
        icon={ScanText}
        aria-label="Only this section"
        title={`Only this section (${formatShortcut(SHORTCUTS.onlySection.keys)})`}
        aria-pressed={isAlone}
        className={cn(isAlone && 'bg-accent-soft text-accent hover:text-accent')}
        onClick={onSwitchAlone}
      >
        <span className={cn(!isAlone && '@max-3xl:hidden')}>Only this section</span>
      </Button>
    </>
  );
}
