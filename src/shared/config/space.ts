import { BASES, spaceAt, type Space } from '@/domain';

/** The workspace that this page shows. Going to another one loads the page anew, so it never changes. */
export const SPACE: Space = spaceAt(globalThis.location?.pathname ?? '/');
export const SPACE_NAMES: Readonly<Record<Space, string>> = { tech: 'Tech', life: 'Life' };
/** The one with which it shares the kinds of line, and nothing else. */
export const OTHER_SPACE: Space = SPACE === 'tech' ? 'life' : 'tech';
/** What comes before every path of the browser. */
export const PAGES_BASE = BASES[SPACE].pages;
/** What comes before every path of the API. */
export const API_BASE = BASES[SPACE].api;
/** Only Tech is practiced: whatever is about results, and the fields that practice fills in, asks this. */
export const IS_PRACTICED = SPACE === 'tech';

/** Render has a page of its own (`render.html`) and belongs to no workspace: docs/decisions/0020-render.md */
export const RENDER_PATH = '/render';
/**
 * Opens a page of Render whose address he knows, such as "kafka#ack" for `https://render.…/kafka#ack`. It can be private, and then only the app can open it for him: it gets a ticket
 * from the server and goes on to the page (`OpenPage` in app/render). Everything in the address of a browser works like this, also a new tab with the middle button.
 */
export const toRenderPage = (page: string): string =>
  `${RENDER_PATH}#${OPEN}${encodeURIComponent(page)}`;
/** The page that such an address opens. Null for the list. */
export function renderPageIn(hash: string): string | null {
  if (!hash.startsWith(`#${OPEN}`)) return null;
  try {
    return decodeURIComponent(hash.slice(OPEN.length + 1));
  } catch {
    return null;
  }
}
const OPEN = 'open=';

/** The places of the app between which the user goes at the top left. */
export type Tab = Space | 'render';
/** Where this page is. As with the workspace, going to another one loads the page anew. */
export const TAB: Tab = globalThis.location?.pathname === RENDER_PATH ? 'render' : SPACE;
