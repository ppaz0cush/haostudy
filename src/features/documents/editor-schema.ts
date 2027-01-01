import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  type PartialBlock,
} from '@blocknote/core';
import { DIAGRAM_BLOCK, type DocBlock } from '@/domain';
import { createCalloutBlock } from './CalloutBlock';
import { createDiagramSpec, readInside } from './DiagramBlock';
import { createDrawingBlock } from './DrawingBlock';
import { CODE_LANGUAGES, resolveLanguage } from './highlight';
import { STYLE_SPECS, withNotes } from './note-schema';
import { createPluggedBlocks } from './PluggedBlock';

const code = createCodeBlockSpec({
  defaultLanguage: 'text',
  supportedLanguages: Object.fromEntries(
    Object.entries<{ name: string; aliases?: readonly string[] }>(CODE_LANGUAGES).map(
      ([key, { name, aliases = [] }]) => [key, { name, aliases: [...aliases] }],
    ),
  ),
});
const { implementation } = code;

/** The kinds of blocks that can be written. The reader must be able to show all of them. */
export const schema = BlockNoteSchema.create({
  styleSpecs: STYLE_SPECS,
  blockSpecs: withNotes({
    ...defaultBlockSpecs,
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
    diagram: createDiagramSpec(),
    // Only whoever brings them knows their types.
    ...(createPluggedBlocks() as object),
  }),
});

export type DocumentEditor = typeof schema.BlockNoteEditor;

export type EditorBlock = DocumentEditor['document'][number];

/**
 * For the editor, a diagram is one block without anything below it, and what is in it is only a property. If its layers and notes were blocks of the editor, even hidden
 * ones, then Backspace, Tab and moving could pull other text into the diagram, or its parts out of it.
 */
function packed(block: DocBlock): DocBlock {
  if (block.type === DIAGRAM_BLOCK) {
    const props = { ...block.props, inside: JSON.stringify(block.children) };
    return { ...block, props, children: [] };
  }
  const children = eachPart(block.children, packed);
  return children === block.children ? block : { ...block, children };
}

function unpacked(block: DocBlock): DocBlock {
  if (block.type === DIAGRAM_BLOCK) {
    const { inside, ...props } = block.props;
    return { ...block, props, children: readInside(inside) };
  }
  const children = eachPart(block.children, unpacked);
  return children === block.children ? block : { ...block, children };
}

/** The same list when nothing in it is different, as in every text without a diagram. */
function eachPart(blocks: DocBlock[], change: (block: DocBlock) => DocBlock): DocBlock[] {
  const next = blocks.map(change);
  return next.some((block, index) => block !== blocks[index]) ? next : blocks;
}

/** Except for diagrams, our stored blocks have the same structure as BlockNote's. This is where the types meet. */
export const toEditor = (blocks: readonly DocBlock[]) =>
  eachPart(blocks as DocBlock[], packed) as unknown as PartialBlock<typeof schema.blockSchema>[];
export const fromEditor = (blocks: unknown) => eachPart(blocks as DocBlock[], unpacked);
