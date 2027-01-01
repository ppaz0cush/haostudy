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
/** The places of the app between which the user goes at the top left. */
export type Tab = Space | 'render';
/** Where this page is. As with the workspace, going to another one loads the page anew. */
export const TAB: Tab = globalThis.location?.pathname === RENDER_PATH ? 'render' : SPACE;
