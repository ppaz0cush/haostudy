/**
 * There are two workspaces: the main one, and Draft for thinking and for notes that do not last. They share everything that the app can do, and no data: nothing
 * of one is ever found, counted or linked in the other. Nothing in Draft is practiced, so it has no questions. Why: docs/decisions/0018-draft.md
 */
export type Space = 'main' | 'draft';

/** Where the pages and the API of Draft begin. Those of the main workspace begin at the root. */
export const DRAFT_PATH = '/draft';

/** Which workspace a path of this website belongs to. */
export const spaceAt = (path: string): Space =>
  path === DRAFT_PATH || path.startsWith(`${DRAFT_PATH}/`) ? 'draft' : 'main';

const ONLY_IN_MAIN: readonly string[] = ['questions', 'questionReviews', 'attempts'];

/** Whether a record can only be in the main workspace: questions with all practice, and the pages and views that show them. */
export const isAboutQuestions = (table: string, record: object | null): boolean =>
  ONLY_IN_MAIN.includes(table) ||
  (record !== null && 'scope' in record && record.scope === 'questions');
