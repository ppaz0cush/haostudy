import type { Id, Timestamps } from './common';

/**
 * What a text can start with, such as the headings of a design problem. Its own text is an ordinary document, so it is
 * written like any other. Texts that were started with it are copies and know nothing of it.
 */
export interface Template extends Timestamps {
  id: Id;
  name: string;
  /** Null as long as nothing was written in it. */
  documentId: Id | null;
  /** What a concept is filed under when it is started with this. The first one gives it its color. */
  topicIds: readonly Id[];
  order: number;
}
