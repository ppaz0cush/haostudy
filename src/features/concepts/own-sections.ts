import { lazy } from 'react';
import type { ConceptSection } from './concept-sections';

export const linesSection: ConceptSection = {
  id: 'lines',
  Content: lazy(() => import('./lines/LinesSection')),
};

export const appearsInSection: ConceptSection = {
  id: 'appears-in',
  Content: lazy(() => import('./AppearsIn')),
};
