import { Popover } from '@base-ui/react/popover';
import type { ReactNode } from 'react';

interface NestedPopoverProps {
  /** Names the button, together with what is chosen. */
  label: string;
  /** The content of the button. */
  children: ReactNode;
  content: ReactNode;
  className?: string;
}

/**
 * A button with a popover that opens on top of another one and leaves it open. Everywhere else use `openPopover`, of which
 * there is only one at a time.
 */
export function NestedPopover({ label, children, content, className }: NestedPopoverProps) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={label} className={className}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup
            data-overlay
            className="max-h-(--available-height) overflow-hidden rounded-lg bg-raised shadow-popup outline-none"
          >
            {content}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
