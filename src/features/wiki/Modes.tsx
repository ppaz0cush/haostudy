import { ScanText } from 'lucide-react';
import { useMatch } from 'react-router';
import { IS_WIKI } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { setEditing, useIsEditing, useReader } from './wiki-view';

const MODES = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
] as const;

/** Whether an article is open and nothing should be around it. */
export function useIsAlone(): boolean {
  const isOn = useReader((state) => state.onlySection);
  const article = useMatch('/articles/:articleId');
  return IS_WIKI && isOn && article !== null;
}

/** The two choices for every article: whether it can be changed, and whether anything is around the chosen section. */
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
        title={formatShortcut(SHORTCUTS.onlySection.keys)}
        aria-pressed={isAlone}
        className={cn(isAlone && 'bg-accent-soft text-accent hover:text-accent')}
        onClick={onSwitchAlone}
      >
        Only this section
      </Button>
    </>
  );
}
