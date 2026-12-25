import { BlockNoteSchema, createCodeBlockSpec, type PartialBlock } from '@blocknote/core';
import type { DocBlock } from '@/domain';
import { createDrawingBlock } from './DrawingBlock';
import { CODE_LANGUAGES } from './highlight';

/** The kinds of blocks that can be written. The reader must be able to show all of them. */
export const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec({
      defaultLanguage: 'text',
      supportedLanguages: Object.fromEntries(
        Object.entries<{ name: string; aliases?: readonly string[] }>(CODE_LANGUAGES).map(
          ([key, { name, aliases = [] }]) => [key, { name, aliases: [...aliases] }],
        ),
      ),
    }),
    drawing: createDrawingBlock(),
  },
});

export type DocumentEditor = typeof schema.BlockNoteEditor;

type EditorBlock = PartialBlock<typeof schema.blockSchema>;

/** Our stored blocks have the same structure as BlockNote's; this is where the types meet. */
export const toEditor = (blocks: readonly DocBlock[]) => blocks as unknown as EditorBlock[];
export const fromEditor = (blocks: unknown) => blocks as DocBlock[];
