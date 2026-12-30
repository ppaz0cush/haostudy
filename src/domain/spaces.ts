/**
 * There are two workspaces: the main one, and Draft for thinking and for notes that do not last. They share everything that the app can do, and no data: nothing
 * of one is ever found, counted or linked in the other. Nothing in Draft is practiced, so it has no questions. Why: docs/decisions/0018-draft.md
 */
export type Space = 'main' | 'draft';

/**
 * What comes before the paths of a workspace: before those of its pages, and before those of its API. The API of the main one is at the root for
 * ever, because programs and connected AIs know it there. Why: docs/decisions/0019-main-has-an-address.md
 */
export const BASES: Readonly<Record<Space, { pages: string; api: string }>> = {
  main: { pages: '/main', api: '' },
  draft: { pages: '/draft', api: '/draft' },
};

/**
 * Which workspace a path names, and what follows. It names none when it is an address from before the main workspace had one, or a path inside of a workspace,
 * which is what texts and drawings contain: "/concepts/cpt_1".
 */
export function splitPath(path: string): { space: Space | null; inside: string } {
  const [base = '', space] = /^\/(main|draft)(?=[/?#]|$)/.exec(path) ?? [];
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

/** Whether a record can only be in the main workspace: questions with all practice, and the pages and views that show them. */
export const isAboutQuestions = (table: string, record: object | null): boolean =>
  ONLY_IN_MAIN.includes(table) ||
  (record !== null && 'scope' in record && record.scope === 'questions');
