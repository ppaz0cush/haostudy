import { BlockNoteSchema, createCodeBlockSpec, type PartialBlock } from '@blocknote/core';
import type { DocBlock } from '@/domain';
import { IS_WIKI } from '@/shared/config/space';
import { createCalloutBlock } from './CalloutBlock';
import { createDiagramBlock } from './DiagramBlock';
import { createDrawingBlock } from './DrawingBlock';
import { CODE_LANGUAGES, resolveLanguage } from './highlight';

const code = createCodeBlockSpec({
  defaultLanguage: 'text',
  supportedLanguages: Object.fromEntries(
    Object.entries<{ name: string; aliases?: readonly string[] }>(CODE_LANGUAGES).map(
      ([key, { name, aliases = [] }]) => [key, { name, aliases: [...aliases] }],
    ),
  ),
});
const { implementation } = code;

const wikiBlocks = { diagram: createDiagramBlock() };

/** The kinds of blocks that can be written. The reader must be able to show all of them. */
export const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: {
      ...code,
      implementation: {
        ...implementation,
        meta: {
          ...implementation.meta,
          // One language that the highlighter does not know would take the colors from all code of the document.
          highlight: ({ props }: { props: { language?: unknown } }) =>
            resolveLanguage(String(props.language)),
        },
      },
    },
    callout: createCalloutBlock(),
    drawing: createDrawingBlock(),
    // Elsewhere it does not exist, whatever the type says: a pasted one falls away.
    ...(IS_WIKI ? wikiBlocks : ({} as typeof wikiBlocks)),
  },
});

export type DocumentEditor = typeof schema.BlockNoteEditor;

export type EditorBlock = DocumentEditor['document'][number];

/** Our stored blocks have the same structure as BlockNote's; this is where the types meet. */
export const toEditor = (blocks: readonly DocBlock[]) =>
  blocks as unknown as PartialBlock<typeof schema.blockSchema>[];
export const fromEditor = (blocks: unknown) => blocks as DocBlock[];
