import type { ColorName, Id, Timestamps } from './common';

/** What concepts are about, such as Redis. A concept can have several. */
export interface Topic extends Timestamps {
  id: Id;
  name: string;
  color: ColorName;
  /** The topic above it. Null at the top. */
  parentId: Id | null;
  order: number;
}
