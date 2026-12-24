import { Tooltip as Base } from '@base-ui/react/tooltip';
import type { ReactElement } from 'react';
import { formatShortcut } from '../shortcuts';
import { Kbd } from './Kbd';

interface TooltipProps {
  label: string;
  /** Keys as written in SHORTCUTS. */
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactElement<Record<string, unknown>>;
}

export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  return (
    <Base.Root>
      <Base.Trigger render={children} />
      <Base.Portal>
        <Base.Positioner side={side} sideOffset={6} className="z-60">
          <Base.Popup className="flex items-center gap-2 rounded-md bg-raised px-2 py-1 text-xs text-fg shadow-popup">
            {label}
            {shortcut && <Kbd>{formatShortcut(shortcut)}</Kbd>}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

export const TooltipProvider = Base.Provider;
