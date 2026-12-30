import { pathIn, type Id, type Space } from '@/domain';

/** Where the app shows something in each of its workspaces, see `routes` in src/navigation. A test compares both (src/app/ai-pages.test.tsx). */
export const PATHS = {
  concept: (id: Id) => `/concepts/${id}`,
  question: (id: Id) => `/questions/${id}`,
  attempt: (questionId: Id, id: Id) => `/questions/${questionId}/attempts/${id}`,
  board: (id: Id) => `/boards/${id}`,
  topic: (id: Id) => `/topics/${id}`,
  template: (id: Id) => `/settings/templates/${id}`,
  kind: (id: Id) => `/settings/relationships/${id}`,
  main: (of: Scope) => MAIN[of],
  subpage: (of: Scope, id: Id) => `${MAIN[of]}/pages/${id}`,
  /** A tab of the first subpage that has it, or of the main page. */
  view: ({ of, subpageIds: [subpageId] }: { of: Scope; subpageIds: readonly Id[] }) =>
    subpageId ? `${MAIN[of]}/pages/${subpageId}` : MAIN[of],
  /** The file itself. It has no page. */
  file: (id: Id) => `/api/v1/files/${id}/content`,
} as const;

type Scope = keyof typeof MAIN;
const MAIN = { concepts: '/knowledge', questions: '/questions', boards: '/boards' } as const;

/** The address that an answer has for something in the workspace that a tool is about. The user can open it, and an AI can send it back. */
export const urlOf = ({ origin, space }: { origin: string; space: Space }, path: string): string =>
  origin + pathIn(space, path);
