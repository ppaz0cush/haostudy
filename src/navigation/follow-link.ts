import { useNavigate } from 'react-router';
import { hrefOf, pathOf, tabHrefOf } from './address';
import { peekTargetOf, usePeek } from './peek';

/**
 * Follows a link inside a document or drawing: concepts open in the side panel, other pages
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
      window.open(tabHrefOf(href), '_blank', 'noopener');
      return;
    }
    const target = peekTargetOf(path);
    if (target) open(target);
    else void navigate(path);
  };
}

/** For the middle button, with which the browser follows a link itself. Wherever the link is: in a text, a note or a list. */
export function followWithMiddleButton(event: MouseEvent): void {
  const link = event.button === 1 && event.target instanceof Element && event.target.closest('a');
  const href = link && link.getAttribute('href');
  if (!href || tabHrefOf(href) === hrefOf(href)) return;
  event.preventDefault();
  window.open(tabHrefOf(href), '_blank', 'noopener');
}
