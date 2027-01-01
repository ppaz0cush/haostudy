import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { BLOCK_KINDS, type DocBlock, type Id, type Space } from '@/domain';
import { createRegistry } from '@/shared/lib/registry';

/** Each property with the value that means “not set”, and no other types: this is what a block can store. */
export type BlockProps = Readonly<Record<string, string | number | boolean>>;

export interface PageBlockProps<P extends BlockProps = BlockProps> {
  blockId: Id;
  props: P;
  /** The concept whose page it is. Null where a text is only looked at, such as an earlier version. */
  pageOf: Id | null;
  /** One step of Ctrl+Z in the text. Null where it can only be read. */
  onChange: ((props: Partial<P>) => void) | null;
}

/**
 * A block that a feature brings, such as a question or a table view. It has no text of its own in the editor: everything is in its `props`, or in the record that they
 * name. Its name and properties also stand in `BLOCK_KINDS` (`src/domain/document/vocabulary.ts`), with `isPluggedIn`, because the server has to know them.
 */
export interface PageBlock<P extends BlockProps = BlockProps> {
  /** The type of the block, as it is stored for ever. */
  id: string;
  /** What “/” calls it. */
  label: string;
  icon: LucideIcon;
  /** Other names by which somebody could look for it there. */
  aliases: readonly string[];
  /** What a block has that says nothing. */
  props: P;
  /**
   * What a new one begins with. It may ask for something, and make records for it in one `transact`. Null: no block is added after all. Without it, the block is empty.
   * The block itself is a step of the text: Ctrl+Z there takes only the block away, and never the records.
   */
  begin?: (pageOf: Id | null) => Partial<P> | null | Promise<Partial<P> | null>;
  /** Shows it, in the editor and where the page is only read. An error in it stays in the block. */
  Content: ComponentType<PageBlockProps<P>>;
  /** What another program gets when the block is copied. */
  inWords: (props: P) => string;
  /** In all of Tech and Life, if nothing is said. */
  spaces?: readonly Space[];
}

/** Makes an entry of the list whose `Content` knows the types of its properties: `definePageBlock({ props: { count: 0 }, … })`. */
export const definePageBlock = <P extends BlockProps>(block: PageBlock<P>): PageBlock =>
  block as unknown as PageBlock;

/** For the editor, for reading and for “/”. `src/app/plugged-in.ts` fills it. */
export const PAGE_BLOCKS = createRegistry<PageBlock>();

/** Blocks in a text that the app knows, but that nobody brings here. The editor would fail to open such a text, like one with something unknown. */
export const findMissingBlocks = (blocks: readonly DocBlock[]): string[] => [
  ...new Set(
    blocks.flatMap(({ type, children }) => [
      ...(BLOCK_KINDS[type]?.isPluggedIn && !PAGE_BLOCKS.find(type) ? [type] : []),
      ...findMissingBlocks(children),
    ]),
  ),
];
