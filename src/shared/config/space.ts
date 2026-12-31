import { BASES, spaceAt, type Space } from '@/domain';

/** The workspace that this page shows. Going to another one loads the page anew, so it never changes. */
export const SPACE: Space = spaceAt(globalThis.location?.pathname ?? '/');
/** What comes before every path of the browser. */
export const PAGES_BASE = BASES[SPACE].pages;
/** What comes before every path of the API. */
export const API_BASE = BASES[SPACE].api;
/** Only the main workspace is practiced. Whatever is about questions, practice or revision asks this before it shows itself. */
export const HAS_QUESTIONS = SPACE === 'main';
/** The Wiki has nothing but texts with their diagrams. */
export const IS_WIKI = SPACE === 'wiki';
/** What groups things: the same records are called tags in the Wiki. */
export const TOPIC_WORDS = IS_WIKI
  ? { one: 'tag', many: 'tags', title: 'Tags' }
  : { one: 'topic', many: 'topics', title: 'Topics' };

/** The same record is called a wiki there. */
export const CONCEPT_WORDS = IS_WIKI
  ? ({ one: 'wiki', title: 'Wiki' } as const)
  : ({ one: 'concept', title: 'Concept' } as const);

/** Render has a page of its own (`render.html`) and belongs to no workspace: docs/decisions/0020-render.md */
export const RENDER_PATH = '/render';
/** The places of the app between which the user goes at the top left. */
export type Tab = Space | 'render';
/** Where this page is. As with the workspace, going to another one loads the page anew. */
export const TAB: Tab = globalThis.location?.pathname === RENDER_PATH ? 'render' : SPACE;
