import { useNavigate } from 'react-router';
import { hrefOf, pathOf } from './address';
import { peekTargetOf, usePeek, type PeekTarget } from './peek';

/** The concept or question of this workspace that a link leads to, whether it is written as a path or as a whole address. */
export function linkTarget(href: string): PeekTarget | null {
  const path = pathOf(href);
  return path === null ? null : peekTargetOf(path);
}

/**
 * Follows a link inside a document or drawing: concepts and questions open in the side panel, other pages
 * of this workspace in place, and everything else in a new tab.
 */
export function useFollowLink(): (
  href: string,
  event: { ctrlKey: boolean; metaKey: boolean },
) => void {
  const { open } = usePeek();
  const navigate = useNavigate();
  return (href, { ctrlKey, metaKey }) => {
    const path = pathOf(href);
    if (!path || ctrlKey || metaKey) {
      window.open(hrefOf(href), '_blank', 'noopener');
      return;
    }
    const target = peekTargetOf(path);
    if (target) open(target);
    else void navigate(path);
  };
}
