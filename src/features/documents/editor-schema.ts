import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  type PartialBlock,
} from '@blocknote/core';
import {
  withFittingColumns,
  withFittingTables,
  withHeadersCountedOnce,
  type DocBlock,
} from '@/domain';
import { createCalloutBlock } from './CalloutBlock';
import { columnBlocks } from './column-blocks';
import { createDrawingBlock } from './DrawingBlock';
import { CODE_LANGUAGES, resolveLanguage } from './highlight';
import { STYLE_SPECS, withNotes } from './note-schema';
import { createPluggedBlocks } from './PluggedBlock';
import { keepHeadersFirst } from './table-headers';

const code = createCodeBlockSpec({
  defaultLanguage: 'text',
  supportedLanguages: Object.fromEntries(
    Object.entries<{ name: string; aliases?: readonly string[] }>(CODE_LANGUAGES).map(
      ([key, { name, aliases = [] }]) => [key, { name, aliases: [...aliases] }],
    ),
  ),
});
const { implementation } = code;
const { table } = defaultBlockSpecs;

/** The kinds of blocks that can be written. The reader must be able to show all of them. */
export const schema = BlockNoteSchema.create({
  styleSpecs: STYLE_SPECS,
  blockSpecs: withNotes({
    ...defaultBlockSpecs,
    table: { ...table, extensions: [...(table.extensions ?? []), keepHeadersFirst] },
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
    ...columnBlocks,
    drawing: createDrawingBlock(),
    // Only whoever brings them knows their types.
    ...(createPluggedBlocks() as object),
  }),
});

export type DocumentEditor = typeof schema.BlockNoteEditor;

export type EditorBlock = DocumentEditor['document'][number];

/** Our stored blocks have the same structure as BlockNote's. This is where the types meet. The editor fails with columns that are none, and with merged cells that do not fit together. */
export const toEditor = (blocks: readonly DocBlock[]) =>
  withFittingTables(withFittingColumns(blocks)) as unknown as PartialBlock<
    typeof schema.blockSchema
  >[];
export const fromEditor = (blocks: unknown) =>
  withHeadersCountedOnce(blocks as DocBlock[]) as DocBlock[];
