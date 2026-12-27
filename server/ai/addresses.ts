import type { Id } from '@/domain';

/** Where the app shows something, see `routes` in src/navigation. A test compares both. */
const PAGES = {
  concept: '/concepts/',
  question: '/questions/',
  board: '/boards/',
  topic: '/topics/',
} as const;

export const addressOf = (origin: string, type: keyof typeof PAGES, id: Id): string =>
  `${origin}${PAGES[type]}${id}`;
