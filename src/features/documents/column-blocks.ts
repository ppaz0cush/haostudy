import {
  createExtension,
  getNearestBlockPos,
  type ExtensionFactoryInstance,
} from '@blocknote/core';
import type { DropCursorOptions } from '@blocknote/core/extensions';
import { ColumnBlock, ColumnListBlock } from '@blocknote/xl-multi-column';
import { closeHistory } from '@tiptap/pm/history';
import type { ResolvedPos, Slice } from '@tiptap/pm/model';
import { Plugin, type PluginView } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { COLUMN, COLUMN_LIST } from '@/domain';
import { keepColumnsInOrder } from './column-content';

/*
 * The add-on of BlockNote for columns, and what is different here. Tried with version 0.59:
 * - A block that is dragged straight down by its handle is only moved. The add-on would make a column of it, because the handle is left of the text.
 * - There are no columns in columns, also not in a box that is in one.
 * - Dragging the border selects no words and is one step for Ctrl+Z, and there is no border where the columns stand below each other.
 */

/** How near to the edge of a block another one is dropped to stand beside it: pixels, and a part of its width. */
const LEFT_EDGE = 16;
const RIGHT_EDGE = 0.1;

interface Edge {
  side: 'left' | 'right';
  /** The block, or the whole column that it is in. */
  $block: ResolvedPos;
  /** Where the add-on looks for the mouse. */
  at: { clientX: number; clientY: number };
}

const hasColumns = (slice: Slice | undefined): boolean => {
  let found = false;
  slice?.content.descendants(({ type }) => {
    found ||= type.name === COLUMN_LIST;
    return !found;
  });
  return found;
};

/** Null where a block is dropped between others, as always. */
function edgeAt(view: EditorView, event: DragEvent, slice: Slice | undefined): Edge | null {
  const { doc } = view.state;
  const { clientX, clientY } = event;
  const at = view.posAtCoords({ left: clientX, top: clientY });
  if (!at || hasColumns(slice)) return null;
  let $block = doc.resolve(getNearestBlockPos(doc, at.pos).posBeforeNode);
  const around = Array.from({ length: $block.depth }, (_, depth) => $block.node(depth).type.name);
  if ($block.parent.type.name === COLUMN) $block = doc.resolve($block.before());
  else if (around.includes(COLUMN)) return null;
  const element = view.nodeDOM($block.pos);
  if (!(element instanceof Element)) return null;
  const { left, right, width } = element.getBoundingClientRect();
  if (clientX >= right - width * RIGHT_EDGE) return { side: 'right', $block, at: event };
  // Left of the other columns is right of the one before, and the handles of their blocks are there.
  const isFirst = $block.nodeAfter?.type.name !== COLUMN || $block.index() === 0;
  const isLeft = isFirst && clientX > left && clientX <= left + LEFT_EDGE;
  return isLeft ? { side: 'left', $block, at: { clientX: left, clientY } } : null;
}

/** Shows a line beside the block where it would become a column. */
export const columnDropCursor: DropCursorOptions = {
  hooks: {
    computeDropPosition: ({ view, event, defaultPosition }) => {
      const edge = edgeAt(view, event, view.dragging?.slice);
      return edge
        ? { pos: edge.$block.pos, orientation: `block-vertical-${edge.side}` }
        : defaultPosition;
    },
  },
};

const withEdges = (plugin: Plugin): Plugin => {
  const { handleDrop, ...props } = plugin.spec.props ?? {};
  return new Plugin({
    ...plugin.spec,
    props: {
      ...props,
      handleDrop(view, event, slice, moved) {
        const edge = edgeAt(view, event, slice);
        return edge ? handleDrop?.call(plugin, view, edge.at as DragEvent, slice, moved) : false;
      },
    },
  });
};

interface Widths {
  leftColumn: Column;
  rightColumn: Column;
}
interface Column {
  id: string;
  posBeforeNode: number;
  /** At the beginning. */
  widthPercent: number;
}
/** What the add-on knows while a border is dragged. */
type Resizing = { type: string } & Partial<Widths>;
interface ResizeView extends PluginView {
  getColumnHoverOrDefaultState: (event: MouseEvent) => Resizing;
}

const isStacked = (element: Element): boolean => {
  const list = element.closest('.bn-block-column-list');
  return list !== null && getComputedStyle(list).flexDirection === 'column';
};

/** The add-on leaves each step of the mouse out of the history. So all of them are made once more as one. */
function makeStep(view: EditorView, { leftColumn, rightColumn }: Widths): void {
  const columns = [leftColumn, rightColumn].map(({ posBeforeNode, widthPercent }) => ({
    at: posBeforeNode,
    before: widthPercent,
    after: view.state.doc.nodeAt(posBeforeNode)?.attrs.width as number,
  }));
  if (columns.every(({ before, after }) => before === after)) return;
  const set = (which: 'before' | 'after') => {
    const tr = view.state.tr;
    for (const column of columns) tr.setNodeAttribute(column.at, 'width', column[which]);
    return tr;
  };
  view.dispatch(set('before').setMeta('addToHistory', false));
  view.dispatch(closeHistory(set('after')));
}

const withSteps = (plugin: Plugin<Resizing>): Plugin =>
  new Plugin({
    ...plugin.spec,
    props: {
      ...plugin.spec.props,
      handleDOMEvents: {
        // Otherwise the words that the mouse passes are selected.
        mousedown(view) {
          const state = plugin.spec.key?.getState(view.state) as Resizing | undefined;
          if (state?.type !== 'hover-column') return false;
          // So that Ctrl+Z comes here afterwards.
          view.focus();
          return true;
        },
      },
    },
    view(view) {
      // Before the add-on, which forgets the widths.
      const finish = () => {
        const state = plugin.spec.key?.getState(view.state) as Resizing | undefined;
        if (state?.type !== 'resize' || !state.leftColumn || !state.rightColumn) return;
        makeStep(view, state as Resizing & Widths);
      };
      document.body.addEventListener('mouseup', finish);
      const own = plugin.spec.view!(view) as ResizeView;
      const find = own.getColumnHoverOrDefaultState;
      own.getColumnHoverOrDefaultState = (event) =>
        event.target instanceof Element && isStacked(event.target)
          ? { type: 'default' }
          : find(event);
      return {
        ...own,
        destroy() {
          document.body.removeEventListener('mouseup', finish);
          own.destroy?.();
        },
      };
    },
  });

const CHANGED: Readonly<Record<string, (plugin: Plugin) => Plugin>> = {
  multiColumnDropHandler: withEdges,
  columnResize: withSteps,
};

type Given = NonNullable<typeof ColumnBlock.extensions>[number];

const change = (given: Given) =>
  createExtension(({ editor }: Parameters<ExtensionFactoryInstance>[0]) => {
    const extension = typeof given === 'function' ? given({ editor }) : given;
    const changed = CHANGED[extension.key];
    return changed
      ? { ...extension, prosemirrorPlugins: extension.prosemirrorPlugins?.map(changed) ?? [] }
      : extension;
  })();

/** Between two drawings in a column, one writes as outside of columns. The editor asks the kind of the block around them whether the cursor can stand there, and the add-on does not say so. */
const allowGaps = createExtension({
  key: 'columnGaps',
  prosemirrorPlugins: [
    new Plugin({
      view({ state }) {
        state.schema.nodes[COLUMN]!.spec.allowGapCursor = true;
        return {};
      },
    }),
  ],
});

export const columnBlocks = {
  [COLUMN_LIST]: ColumnListBlock,
  [COLUMN]: {
    ...ColumnBlock,
    extensions: [...(ColumnBlock.extensions ?? []).map(change), keepColumnsInOrder, allowGaps],
  },
};
