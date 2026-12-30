import { CONNECT_PATH } from '@/contract';
import { BASES, splitPath } from '@/domain';

/**
 * Until the main workspace got /main, its pages were at the root. These addresses are in bookmarks, in other programs and in texts, so they work for ever: the
 * same place is shown at its present address. The server cannot do it, because it never sees what comes after "#", and is not even asked for "/".
 */
export function leaveOldAddress(): void {
  const { pathname, search, hash } = window.location;
  if (pathname === CONNECT_PATH || splitPath(pathname).space !== null) return;
  // Not a new entry: going back would lead to the old one, and from there to here again.
  window.history.replaceState(
    window.history.state,
    '',
    BASES.main.pages + pathname + search + hash,
  );
}
