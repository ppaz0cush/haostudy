import { pathIn, splitPath } from '@/domain';
import { SPACE } from '@/shared/config/space';

/**
 * The router only knows paths inside of this workspace, such as "/concepts/cpt_1", and texts and drawings contain the same ones. This is what the browser needs for a
 * path that leaves the router, for example in a new tab.
 */
export const hrefOf = (path: string): string =>
  // With two slashes it is another website.
  /^\/(?!\/)/.test(path) && splitPath(path).space === null ? pathIn(SPACE, path) : path;

export const openTab = (path: string): void => void window.open(hrefOf(path), '_blank');

/** The path in this workspace that an address leads to, however it is written. Null when it leads to another website, or to the other workspace. */
export function pathOf(address: string): string | null {
  const { origin } = window.location;
  const url = URL.parse(address, origin);
  if (url?.origin !== origin) return null;
  const { space, inside } = splitPath(url.pathname);
  // A path without a workspace is meant for the one in which it is written. A whole address without one was copied from the main one, before that had /main.
  const meant = space ?? (address.startsWith('/') ? SPACE : 'main');
  return meant === SPACE ? inside + url.search + url.hash : null;
}
