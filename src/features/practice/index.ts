import { lazy } from 'react';
import type { ConceptSection } from '@/features/concepts';
import type { TableAction } from '@/features/tables';
import { PracticeButton } from './PracticeButton';

export { COMES_AGAIN, ORDER_LABELS } from './labels';
export { startPractice } from './running-practice';
export { RunningPracticeLink } from './RunningPracticeLink';

/** Nothing is practiced in Life. */
const spaces = ['tech'] as const;

export const practiceAction: TableAction = { id: 'practice', Button: PracticeButton, spaces };

export const practiceHistory: ConceptSection = {
  id: 'practice',
  Content: lazy(() => import('./ResultHistory')),
  spaces,
};
