import type { LucideIcon } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import type { Contents } from '@/data';
import { BLOCK_KINDS, type DocBlock, type Id, type Space, type Tx } from '@/domain';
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
  /** Takes it out of the text. Null where that can only be read. */
  onRemove: (() => void) | null;
}

/** What a new block has from the beginning. */
export interface Beginning<P extends BlockProps = BlockProps> {
  /** What undoing it is called, such as “Create question”. */
  label: string;
  /** Makes the records for it, in the same step as the block itself: one Ctrl+Z takes back both, in the text and everywhere else. */
  make: (tx: Tx, contents: Contents) => Partial<P>;
}

/**
 * A block that a feature brings, such as a question. It has no text of its own in the editor: everything is in its `props`, or in the record that they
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
  /** It may ask for something first. Null: no block is added after all. */
  begin: (pageOf: Id) => Promise<Beginning<P> | null>;
  /** What its copy on a page has that begins with a template. Null, or without this: the same. */
  renew?: (props: P, pageOf: Id) => Promise<Beginning<P> | null>;
  /** Shows it, in the editor and where the page is only read. An error in it stays in the block. */
  Content: ComponentType<PageBlockProps<P>>;
  /** Enter presses its link when it is selected. */
  opensWithEnter?: true;
  /** What another program gets when the block is copied. */
  inWords: (props: P) => ReactNode;
  /** In both workspaces, if nothing is said. */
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
