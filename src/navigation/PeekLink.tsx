import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { peekHref, usePeek, type PeekTarget } from './peek';

interface PeekLinkProps extends Omit<ComponentProps<typeof Link>, 'to'> {
  item: PeekTarget;
}

/**
 * Link to a concept or question. A click opens the side panel; Ctrl+click and middle click open
 * the full page in a new tab, because it is an ordinary link.
 */
export function PeekLink({ item, className, onClick, ...props }: PeekLinkProps) {
  const { open } = usePeek();
  return (
    <Link
      to={peekHref(item)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        open(item);
      }}
      className={cn('hover:underline', className)}
      {...props}
    />
  );
}
