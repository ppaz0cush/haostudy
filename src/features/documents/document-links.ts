import { useNavigate } from 'react-router';
import { peekTargetOf, usePeek } from '@/navigation';

/** Recognizes links to this app, whether written as a path or as a copied URL. */
function internalPath(href: string): string | null {
  if (href.startsWith('/')) return href;
  try {
    const url = new URL(href);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}

/**
 * Follows a link inside a document: concepts and questions open in the side panel, other pages
 * of the app in place, and external sites in a new tab.
 */
export function useFollowLink(): (
  href: string,
  event: { ctrlKey: boolean; metaKey: boolean },
) => void {
  const { open } = usePeek();
  const navigate = useNavigate();
  return (href, { ctrlKey, metaKey }) => {
    const path = internalPath(href);
    if (!path || ctrlKey || metaKey) {
      window.open(href, '_blank', 'noopener');
      return;
    }
    const target = peekTargetOf(path);
    if (target) open(target);
    else void navigate(path);
  };
}
