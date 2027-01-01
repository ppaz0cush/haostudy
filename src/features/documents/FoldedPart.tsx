import { ChevronRight } from 'lucide-react';
import { createContext, use, useState, type CSSProperties, type ReactNode } from 'react';
import type { Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { isLeftOpen, leaveOpen } from './left-open';

/** Whether folded parts are open, whatever the user has left open. */
export const ShowsEverything = createContext(false);

/**
 * A part of a text that can be closed, so that only its first line is left. The browser's own element, because the
 * search of the browser opens it when it finds something inside.
 */
export function FoldedPart({
  id,
  title,
  aside,
  className,
  style,
  children,
}: {
  id: Id;
  title: ReactNode;
  /** Stays when the rest is closed. */
  aside?: ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const showsEverything = use(ShowsEverything);
  const [isOpen, setOpen] = useState(() => showsEverything || isLeftOpen(id));
  return (
    <details
      data-block={id}
      className={cn('doc-folded', className)}
      style={style}
      open={isOpen}
      onToggle={(event) => {
        const { open } = event.currentTarget;
        if (open === isOpen) return;
        setOpen(open);
        if (!showsEverything) leaveOpen(id, open);
      }}
    >
      <summary>
        <ChevronRight size={18} aria-hidden />
        {title}
        {aside}
      </summary>
      <div>{children}</div>
    </details>
  );
}
