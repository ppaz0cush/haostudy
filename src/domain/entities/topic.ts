import type { ColorName, Id, Timestamps } from './common';

/** A subject area such as Redis. Concepts, questions and boards may belong to many topics. */
export interface Topic extends Timestamps {
  id: Id;
  name: string;
  description: string;
  color: ColorName;
  /** Curated reading order for quickly revising the basics of this topic. */
  fundamentalConceptIds: readonly Id[];
  order: number;
}
