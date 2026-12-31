import type { SubpageScope } from '@/domain';
import { routes } from '@/navigation';
import { IS_WIKI } from '@/shared/config/space';

interface Place {
  /** The main page that these pages are in. */
  name: string;
  path: string;
  /** What is on them. */
  noun: string;
}

export const PLACES: Readonly<Record<SubpageScope, Place>> = {
  // The Wiki has no concepts, and its trial no kind of its own yet.
  concepts: IS_WIKI
    ? { name: 'Wiki', path: routes.articles, noun: 'wiki' }
    : { name: 'Knowledge', path: routes.knowledge, noun: 'concept' },
  questions: { name: 'Questions', path: routes.questions, noun: 'question' },
  boards: { name: 'Boards', path: routes.boards, noun: 'board' },
};
