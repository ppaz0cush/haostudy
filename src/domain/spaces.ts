import { QUESTION_TYPE_ID } from './entities/field';
import { ASKS_ABOUT_ID } from './entities/relationship';
import type { CollectionName } from './transaction';

/**
 * There are two workspaces: Tech, which is practiced, and Life. They share everything that the app can do, and of the data only the kinds of line: nothing else of one is ever
 * found, counted or linked in the other (docs/model.md).
 */
export const SPACES = ['tech', 'life'] as const;
export type Space = (typeof SPACES)[number];

/** Which workspace somebody means who names none, such as a program. */
export const FIRST_SPACE: Space = 'tech';

/** What comes before the paths of a workspace: before those of its pages, and before those of its API. */
export const BASES: Readonly<Record<Space, { pages: string; api: string }>> = {
  tech: { pages: '/tech', api: '' },
  life: { pages: '/life', api: '/life' },
};

/** The beginning of a path that names a workspace. */
const NAMED = new RegExp(`^/(${SPACES.join('|')})(?=[/?#]|$)`);

/** Which workspace a path names, and what follows. It names none when it is a path inside of a workspace, which is what texts and drawings contain: "/concepts/cpt_1". */
export function splitPath(path: string): { space: Space | null; inside: string } {
  const [base = '', space] = NAMED.exec(path) ?? [];
  const inside = path.slice(base.length);
  return {
    space: (space as Space | undefined) ?? null,
    inside: inside.startsWith('/') ? inside : `/${inside}`,
  };
}

/** The workspaces until January 2027, and which one has taken the place of each. Their addresses are in bookmarks. */
const FORMER: Readonly<Record<string, Space>> = { main: 'tech', wiki: 'tech', draft: 'life' };
export const formerSpaceAt = (path: string): Space | undefined =>
  FORMER[path.split(/[/?#]/)[1] ?? ''];

/** Which workspace a path of this website belongs to. */
export const spaceAt = (path: string): Space =>
  splitPath(path).space ?? formerSpaceAt(path) ?? FIRST_SPACE;

/** Where the website has something that is at this path inside of a workspace. */
export const pathIn = (space: Space, inside: string): string =>
  BASES[space][inside.startsWith('/api/') ? 'api' : 'pages'] + inside;

/** Those that are about practice, which Life does not have. */
const PRACTICE: readonly CollectionName[] = ['practiceResults'];

/** Whether a record can never be in Life, because nothing is practiced there: results, the type "question", concepts of that type, and the kind of line "asks about". */
export const isAboutPractice = (table: string, record: object | null): boolean =>
  (PRACTICE as readonly string[]).includes(table) ||
  (record !== null &&
    (('id' in record && (record.id === QUESTION_TYPE_ID || record.id === ASKS_ABOUT_ID)) ||
      ('typeId' in record && record.typeId === QUESTION_TYPE_ID)));
