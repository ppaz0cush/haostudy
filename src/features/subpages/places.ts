import type { SubpageScope } from '@/domain';
import { routes } from '@/navigation';
import { CONCEPT_WORDS, IS_WIKI } from '@/shared/config/space';

interface Place {
  /** The main page that these pages are in. */
  name: string;
  path: string;
  /** What is on them. */
  noun: string;
}

export const PLACES: Readonly<Record<SubpageScope, Place>> = {
  concepts: {
    name: IS_WIKI ? 'Wiki' : 'Knowledge',
    path: routes.knowledge,
    noun: CONCEPT_WORDS.one,
  },
  questions: { name: 'Questions', path: routes.questions, noun: 'question' },
  boards: { name: 'Boards', path: routes.boards, noun: 'board' },
};
