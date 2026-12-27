import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { isSameContent } from '../document/same-content';

export const byId = (blocks: readonly DocBlock[]) =>
  new Map(blocks.map((block) => [block.id, block]));

/** All blocks, also those inside of others. */
export const allOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allOf(block.children)]);

/** Whether two blocks say the same and look the same, whatever is inside of them. */
export const isSameAlone = (one: DocBlock | undefined, other: DocBlock | undefined): boolean =>
  one === other ||
  (one !== undefined &&
    other !== undefined &&
    one.type === other.type &&
    isSameContent(one.content, other.content) &&
    isSameContent(one.props, other.props));

export interface TextVersions {
  /** What something has turned into `after`, and how it is now. */
  before: readonly DocBlock[];
  after: readonly DocBlock[];
  current: readonly DocBlock[];
  /** All blocks of the first two, also those inside of others. */
  had: ReadonlyMap<Id, DocBlock>;
  left: ReadonlyMap<Id, DocBlock>;
}
