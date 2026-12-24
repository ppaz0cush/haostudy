import { BlockNoteSchema, createCodeBlockSpec } from '@blocknote/core';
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
