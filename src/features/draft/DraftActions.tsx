import { BrushCleaning, Flag, type LucideIcon } from 'lucide-react';
import { IconButton } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';
import { markAsHigh, openCleanUp } from './tidy-draft';

interface DraftAction {
  id: string;
  label: string;
  icon: LucideIcon;
  /** What it does to his notes. */
  hint: string;
  run: () => Promise<void>;
}

/** What there is only in Draft. The sidebar and Ctrl+K have both of them. */
export const DRAFT_ACTIONS: readonly DraftAction[] = [
  {
    id: 'mark-high',
    label: 'Mark as High',
    icon: Flag,
    hint: 'Every concept on a High board gets the priority High, too',
    run: markAsHigh,
  },
  {
    id: 'clean-up',
    label: 'Clean up…',
    icon: BrushCleaning,
    hint: 'Shows what is neither High nor on a High board, and moves it to the trash',
    run: openCleanUp,
  },
];

export function DraftActions({ iconOnly = false }: { iconOnly?: boolean }) {
  if (iconOnly) {
    return DRAFT_ACTIONS.map(({ id, label, icon, run }) => (
      <IconButton key={id} icon={icon} label={label} onClick={() => void run()} />
    ));
  }
  return (
    <div role="group" aria-label="Tidy Draft" className="mt-3 border-t border-line pt-3">
      {DRAFT_ACTIONS.map(({ id, label, icon: Icon, hint, run }) => (
        <Tooltip key={id} label={hint} side="right">
          <button
            type="button"
            onClick={() => void run()}
            className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-fg-muted hover:bg-hover hover:text-fg"
          >
            <Icon size={15} aria-hidden />
            {label}
          </button>
        </Tooltip>
      ))}
    </div>
  );
}
