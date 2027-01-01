import { lazy } from 'react';
import type { ConceptSection } from '@/features/concepts';
import type { TableAction } from '@/features/tables';
import { PracticeButton } from './PracticeButton';

export { startPractice } from './running-practice';

/** Nothing is practiced in Life. */
const spaces = ['tech'] as const;

export const practiceAction: TableAction = { id: 'practice', Button: PracticeButton, spaces };

export const practiceHistory: ConceptSection = {
  id: 'practice',
  Content: lazy(() =>
    import('./ResultHistory').then(({ ResultHistory }) => ({ default: ResultHistory })),
  ),
  spaces,
};
