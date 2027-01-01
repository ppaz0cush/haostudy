import { BASES, spaceAt, type Space } from '@/domain';

/** The workspace that this page shows. Going to another one loads the page anew, so it never changes. */
export const SPACE: Space = spaceAt(globalThis.location?.pathname ?? '/');
/** What comes before every path of the browser. */
export const PAGES_BASE = BASES[SPACE].pages;
/** What comes before every path of the API. */
export const API_BASE = BASES[SPACE].api;
/** Only Tech is practiced: whatever is about results, and the fields that practice fills in, asks this. */
export const IS_PRACTICED = SPACE === 'tech';

/*
 * These say the same everywhere since there are only Tech and Life. They go as soon as nobody asks them any more.
 */
export const HAS_QUESTIONS: boolean = false;
export const IS_WIKI: boolean = false;
export const IS_NEW: boolean = true;
export const HAS_BOARDS: boolean = false;
export const TOPIC_WORDS = { one: 'topic', many: 'topics', title: 'Topics' } as const;
export const CONCEPT_WORDS = { one: 'concept', title: 'Concept' } as const;
export const LINE_WORDS = { one: 'line', many: 'lines', title: 'Lines' } as const;

/** Render has a page of its own (`render.html`) and belongs to no workspace: docs/decisions/0020-render.md */
export const RENDER_PATH = '/render';
/** The places of the app between which the user goes at the top left. */
export type Tab = Space | 'render';
/** Where this page is. As with the workspace, going to another one loads the page anew. */
export const TAB: Tab = globalThis.location?.pathname === RENDER_PATH ? 'render' : SPACE;
