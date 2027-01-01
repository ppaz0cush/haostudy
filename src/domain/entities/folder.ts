import type { Id, Timestamps } from './common';

/** An item on the left side, in which table views are, and other folders as deep as the user likes. It says nothing about concepts. */
export interface Folder extends Timestamps {
  id: Id;
  name: string;
  /** The folder that it is in. Null on the first level. */
  parentId: Id | null;
  /** Among those in the same place. */
  order: number;
}
