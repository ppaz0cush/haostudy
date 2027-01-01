import { pathIn, splitPath } from '@/domain';
import { SPACE, toRenderPage } from '@/shared/config/space';

/**
 * The router only knows paths inside of this workspace, such as "/concepts/cpt_1", and texts and drawings contain the same ones. This is what the browser needs for a
 * path that leaves the router, for example in a new tab.
 */
export const hrefOf = (path: string): string =>
  // With two slashes it is another website.
  /^\/(?!\/)/.test(path) && splitPath(path).space === null ? pathIn(SPACE, path) : path;

/** Where everybody finds what is public. Empty until the app knows it, a moment after it has started. */
let publicAddress = '';
export const setPublicAddress = (address: string): void => void (publicAddress = address);

/**
 * The same for a new tab. At its own address, a page of Render that is private says that there is nothing, so the app opens it (`toRenderPage`). Only there, and not in the `href` of a
 * link: whoever copies that wants to have the address of the page.
 */
export function tabHrefOf(path: string): string {
  const url = publicAddress ? URL.parse(path) : null;
  if (!url || url.origin !== publicAddress) return hrefOf(path);
  const page = url.pathname.slice(1) + url.search + url.hash;
  // That of a concept is the same for everybody.
  return /^(cpt_|$)/.test(page) ? path : toRenderPage(page);
}

export const openTab = (path: string): void => void window.open(hrefOf(path), '_blank');

/** The path in this workspace that an address leads to, however it is written. Null when it leads to another website, or to another workspace. */
export function pathOf(address: string): string | null {
  const { origin } = window.location;
  const url = URL.parse(address, origin);
  if (url?.origin !== origin) return null;
  const { space, inside } = splitPath(url.pathname);
  // A path without a workspace is meant for the one in which it is written.
  return (space ?? SPACE) === SPACE ? inside + url.search + url.hash : null;
}
