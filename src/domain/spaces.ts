import { QUESTION_TYPE_ID } from './entities/field';
import type { CollectionName } from './transaction';

/**
 * There are three workspaces: the main one, Draft for ideas in life, of which only some stay, and the Wiki for system design and the like. They share everything
 * that the app can do, and no data: nothing of one is ever found, counted or linked in another. Only the main one is practiced, so the others have no questions,
 * and the Wiki has nothing but texts with their diagrams: a wiki is what is called a concept elsewhere. Why: docs/decisions/0018-draft.md, 0022-wiki-and-diagrams.md
 *
 * Tech and Life are to take their place, and have other records: everything is a concept there (docs/redesign/model.md). Until then, all five are beside each other.
 */
export const SPACES = ['main', 'draft', 'wiki', 'tech', 'life'] as const;
export type Space = (typeof SPACES)[number];

/** Whether a workspace has the new records instead of the old ones. */
export const isNewSpace = (space: Space): boolean => space === 'tech' || space === 'life';

/**
 * What comes before the paths of a workspace: before those of its pages, and before those of its API. The API of the main one is at the root for
 * ever, because programs and connected AIs know it there. Why: docs/decisions/0019-main-has-an-address.md
 */
export const BASES: Readonly<Record<Space, { pages: string; api: string }>> = {
  main: { pages: '/main', api: '' },
  draft: { pages: '/draft', api: '/draft' },
  wiki: { pages: '/wiki', api: '/wiki' },
  tech: { pages: '/tech', api: '/tech' },
  life: { pages: '/life', api: '/life' },
};

/** The beginning of a path that names a workspace. */
const NAMED = new RegExp(`^/(${SPACES.join('|')})(?=[/?#]|$)`);

/**
 * Which workspace a path names, and what follows. It names none when it is an address from before the main workspace had one, or a path inside of a workspace,
 * which is what texts and drawings contain: "/concepts/cpt_1".
 */
export function splitPath(path: string): { space: Space | null; inside: string } {
  const [base = '', space] = NAMED.exec(path) ?? [];
  const inside = path.slice(base.length);
  return {
    space: (space as Space | undefined) ?? null,
    inside: inside.startsWith('/') ? inside : `/${inside}`,
  };
}

/** Which workspace a path of this website belongs to. */
export const spaceAt = (path: string): Space => splitPath(path).space ?? 'main';

/** Where the website has something that is at this path inside of a workspace. */
export const pathIn = (space: Space, inside: string): string =>
  BASES[space][inside.startsWith('/api/') ? 'api' : 'pages'] + inside;

const ONLY_IN_MAIN: readonly string[] = ['questions', 'questionReviews', 'attempts'];
const NEVER_IN_WIKI: readonly string[] = [
  ...ONLY_IN_MAIN,
  'boards',
  'boardFrames',
  'boardNodes',
  'relationships',
  'relationshipTypes',
];

/** Whether a record can only be in the main workspace: questions with all practice, and the pages and views that show them. */
export const isAboutQuestions = (table: string, record: object | null): boolean =>
  ONLY_IN_MAIN.includes(table) ||
  (record !== null && 'scope' in record && record.scope === 'questions');

/** Whether a record can never be in the Wiki, which has nothing but texts: questions, boards, connections, and the pages and views that show them. */
export const isNeverInWiki = (table: string, record: object | null): boolean =>
  NEVER_IN_WIKI.includes(table) ||
  (record !== null && 'scope' in record && record.scope !== 'concepts');

/** What is a concept in Tech and Life, or has become something else there: a folder, a table view or a drawing on a page. */
const ONLY_IN_OLD: readonly CollectionName[] = [
  'questions',
  'questionReviews',
  'attempts',
  'boards',
  'boardNodes',
  'boardFrames',
  'savedViews',
  'subpages',
  'templates',
];
/** What Tech and Life have, and the others do not. */
const ONLY_IN_NEW: readonly CollectionName[] = [
  'fields',
  'choices',
  'folders',
  'tableViews',
  'practiceResults',
];
/** Those of them that are about practice, which Life does not have. */
const PRACTICE: readonly CollectionName[] = ['practiceResults'];

/** Texts, drawings and files are tables as well, but no collections. */
const isOneOf = (names: readonly string[], table: string): boolean => names.includes(table);

/** Whether only the main workspace, Draft or the Wiki can have such a record. */
export const isOnlyInOld = (table: string): boolean => isOneOf(ONLY_IN_OLD, table);

/** Whether only Tech and Life can have such a record. */
export const isOnlyInNew = (table: string): boolean => isOneOf(ONLY_IN_NEW, table);

/** Whether a record can never be in Life, because nothing is practiced there: results, the type "question", and concepts of that type. */
export const isAboutPractice = (table: string, record: object | null): boolean =>
  isOneOf(PRACTICE, table) ||
  (record !== null &&
    (('id' in record && record.id === QUESTION_TYPE_ID) ||
      ('typeId' in record && record.typeId === QUESTION_TYPE_ID)));
