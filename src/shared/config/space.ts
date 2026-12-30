import { DRAFT_PATH, spaceAt, type Space } from '@/domain';

/** The Wiki is only a trial in this browser. The server does not know it yet, so it is not among the workspaces of the domain. */
export type AppSpace = Space | 'wiki';

export const WIKI_PATH = '/wiki';

const PATHS: Readonly<Record<AppSpace, string>> = { main: '', draft: DRAFT_PATH, wiki: WIKI_PATH };

/** Which workspace a path of this website belongs to. */
export const appSpaceAt = (path: string): AppSpace =>
  path === WIKI_PATH || path.startsWith(`${WIKI_PATH}/`) ? 'wiki' : spaceAt(path);

/** The workspace that this page shows. Going to another one loads the page anew, so it never changes. */
export const SPACE: AppSpace = appSpaceAt(globalThis.location?.pathname ?? '/');
/** What comes before every path of the browser and of the API. */
export const BASE = PATHS[SPACE];
/** Nothing in Draft is practiced. Whatever is about questions, practice or revision asks this before it shows itself. */
export const HAS_QUESTIONS = SPACE === 'main';
/** The Wiki has only articles, and the other two have none. */
export const IS_WIKI = SPACE === 'wiki';
/** What groups things: the same records are called tags in the Wiki. */
export const TOPIC_WORDS = IS_WIKI
  ? { one: 'tag', many: 'tags', title: 'Tags' }
  : { one: 'topic', many: 'topics', title: 'Topics' };

/** The same path without the one of its workspace. */
export const withoutSpace = (path: string): string =>
  path.slice(PATHS[appSpaceAt(path)].length) || '/';
