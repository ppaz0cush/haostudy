import { CONNECT_PATH } from '@/contract';
import { BASES, FIRST_SPACE, formerSpaceAt, splitPath } from '@/domain';

/**
 * Shows an address that names no workspace, or one from before, at its present place. They are in bookmarks and in other programs. Nothing that was in the workspaces from before
 * is at the same place now, so their addresses lead to the beginning of the one that has taken their place. The server cannot do it, because it never sees what comes after "#",
 * and is not even asked for "/".
 */
export function leaveOldAddress(): void {
  const { pathname, search, hash } = window.location;
  if (pathname === CONNECT_PATH || splitPath(pathname).space !== null) return;
  const former = formerSpaceAt(pathname);
  const present = former
    ? BASES[former].pages
    : BASES[FIRST_SPACE].pages + (pathname === '/' ? '' : pathname) + search + hash;
  // Not a new entry: going back would lead to the old one, and from there to here again.
  window.history.replaceState(window.history.state, '', present);
}
