import type { SubpageScope } from '@/domain';
import { routes } from '@/navigation';

interface Place {
  /** The main page that these pages are in. */
  name: string;
  path: string;
  /** What is on them. */
  noun: string;
}

export const PLACES: Readonly<Record<SubpageScope, Place>> = {
  concepts: { name: 'Knowledge', path: routes.knowledge, noun: 'concept' },
  questions: { name: 'Questions', path: routes.questions, noun: 'question' },
  boards: { name: 'Boards', path: routes.boards, noun: 'board' },
};
