import type { Confidence } from './entities';

/** What each confidence level means; shown wherever recall is rated. */
export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  1: 'Blank',
  2: 'Weak',
  3: 'Partial',
  4: 'Good',
  5: 'Fluent',
};

export const confidenceLabel = (confidence: Confidence | null): string =>
  confidence === null ? 'Not rated' : CONFIDENCE_LABELS[confidence];
