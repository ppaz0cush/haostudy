import { createExtension } from '@blocknote/core';
import type { Node } from '@tiptap/pm/model';
import {
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Id } from '@/domain';
import { holdsBlocks } from './block-place';
import type { DocumentEditor } from './editor-schema';
import { isOutside } from './outside-text';

/** From before the first block that is shown to behind the last one. */
interface Range {
  from: number;
  to: number;
}

interface Part {
  headingId: Id | null;
  /** Null while everything is shown. */
  range: Range | null;
  hidden: DecorationSet;
}

const key = new PluginKey<Part>('shownPart');
const EVERYTHING: Part = { headingId: null, range: null, hidden: DecorationSet.empty };

/**
 * Shows only one section, which can be edited like the whole text. Nothing that is done there can reach what is hidden,
 * such as Backspace at its beginning or deleting everything. What others write still arrives everywhere.
 */
export const showPart = createExtension({
  key: 'showPart',
  prosemirrorPlugins: [
    new Plugin<Part>({
      key,
      state: {
        init: () => EVERYTHING,
        apply(tr, part) {
          const chosen = tr.getMeta(key) as { headingId: Id | null } | undefined;
          if (chosen)
            return partOf(tr.doc, chosen.headingId, findSection(tr.doc, chosen.headingId));
          if (!tr.docChanged || !part.range) return part;
          // It follows what is written, so that a heading can be changed or added without anything disappearing.
          const range = follow(tr, part.range);
          const { headingId } = part;
          return partOf(
            tr.doc,
            headingId,
            range.from < range.to ? range : findSection(tr.doc, headingId),
          );
        },
      },
      filterTransaction(tr, state) {
        const range = key.getState(state)?.range;
        if (!range || !tr.docChanged || isOutside(tr)) return true;
        const start = state.doc.content.findDiffStart(tr.doc.content);
        const end = state.doc.content.findDiffEnd(tr.doc.content);
        if (start === null || !end) return true;
        const next = follow(tr, range);
        return start >= range.from && end.a <= range.to && next.from < next.to;
      },
      appendTransaction: (_transactions, _before, state) => keepInside(state),
      props: { decorations: (state) => key.getState(state)?.hidden },
    }),
  ],
});

/** Without a heading, or with one that does not exist, everything is shown. */
export function showSection(editor: DocumentEditor, headingId: Id | null): void {
  if (key.getState(editor.prosemirrorState)?.headingId === headingId) return;
  editor.transact((tr) => tr.setMeta(key, { headingId }));
}

/** Puts the cursor at the end of the section, in a new line if there is nothing to go on in. */
export function continueSection(editor: DocumentEditor): void {
  const range = key.getState(editor.prosemirrorState)?.range;
  if (!range) return;
  editor.transact((tr) => {
    let position = range.to - 1;
    let last = tr.doc.resolve(range.to).nodeBefore;
    while (last && last.childCount > 1) {
      position--;
      last = last.lastChild!.lastChild;
    }
    const content = last?.firstChild;
    if (content?.isTextblock && !content.type.spec.code) {
      tr.setSelection(TextSelection.create(tr.doc, position - 1));
      return;
    }
    const { blockContainer, paragraph } = tr.doc.type.schema.nodes;
    tr.insert(range.to, blockContainer!.create(null, paragraph!.create()));
    tr.setSelection(TextSelection.create(tr.doc, range.to + 2));
  });
  editor.focus();
}

const follow = (tr: Transaction, { from, to }: Range): Range => ({
  from: tr.mapping.map(from, -1),
  to: tr.mapping.map(to, 1),
});

const levelOf = (block: Node): number =>
  block.firstChild?.type.name === 'heading' ? Number(block.firstChild.attrs.level) : Infinity;

/** The heading with everything below it, up to the next one that is as high. */
function findSection(doc: Node, headingId: Id | null): Range | null {
  let found: Range | null = null;
  if (headingId === null) return found;
  doc.descendants((node, position, parent, index) => {
    if (found) return false;
    if (node.type.name !== 'blockContainer') return holdsBlocks(node);
    if (node.attrs.id !== headingId || !parent) return true;
    let to = position + node.nodeSize;
    for (let next = index + 1; next < parent.childCount; next++) {
      const block = parent.child(next);
      if (levelOf(block) <= levelOf(node)) break;
      to += block.nodeSize;
    }
    found = { from: position, to };
    return false;
  });
  return found;
}

function partOf(doc: Node, headingId: Id | null, range: Range | null): Part {
  if (!range) return { ...EVERYTHING, headingId };
  const hidden: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name === 'blockGroup' || !holdsBlocks(node)) return holdsBlocks(node);
    const end = position + node.nodeSize;
    if (end > range.from && position < range.to) return position < range.from;
    hidden.push(Decoration.node(position, end, { class: 'doc-hidden' }));
    return false;
  });
  return { headingId, range, hidden: DecorationSet.create(doc, hidden) };
}

const isInside = ({ from, to }: Selection, range: Range): boolean =>
  from >= range.from && to <= range.to;

function keepInside(state: EditorState): Transaction | null {
  const range = key.getState(state)?.range;
  const { doc, selection } = state;
  if (!range || isInside(selection, range)) return null;
  const at = (position: number) => doc.resolve(Math.min(Math.max(position, range.from), range.to));
  const next =
    selection.from < range.to && selection.to > range.from
      ? TextSelection.between(at(selection.from), at(selection.to))
      : Selection.findFrom(at(selection.from), selection.from < range.from ? 1 : -1, true);
  return next && isInside(next, range) ? state.tr.setSelection(next) : null;
}
