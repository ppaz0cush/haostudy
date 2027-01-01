import { createContext } from 'react';
import { createExtension } from '@blocknote/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node, ResolvedPos } from '@tiptap/pm/model';
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { undoHandle } from '@/data';
import { bothNotes, onOneLine, type Id, type NotePlace } from '@/domain';
import { openConceptPicker } from '@/features/drawings';
import { openNote } from '@/features/notes';
import { toast } from '@/shared/ui/toast';
import { findContents } from './block-place';
import type { DocumentEditor } from './editor-schema';
import { isOutside } from './outside-text';
import type { TextSteps } from './text-steps';

/** A note that was opened here, and where it belongs by now. */
interface OpenedNote {
  blockId: Id;
  /** Null for the note of the whole block. */
  words: { from: number; to: number; text: string } | null;
  /** As this editor has shown or written it last. What differs from it was written elsewhere. */
  last: string;
  /** What somebody has written elsewhere into the same note since it was opened. */
  others: string;
  /** It was written here, and nothing else has happened in the text since. So what is written next is the same step for Ctrl+Z. */
  isOneStep: boolean;
  /** There was no note yet, so nothing else shows what is meant. */
  isNew: boolean;
}

interface NotesState {
  opened: ReadonlyMap<number, OpenedNote>;
  /** ● beside every block with a note or for which one is being written, and the words for which one is. */
  shown: DecorationSet;
}

type Change = (opened: Map<number, OpenedNote>) => void;

const key = new PluginKey<NotesState>('notes');
/** Taking back that a note was deleted is possible for some seconds, and until then others can be opened. */
const REMEMBERED = 20;
const DOT = 'note-dot';
const WORDS = '[data-style-type="note"]';

/** Shows which blocks have a note, and knows where the notes belong that were opened. */
export const showNotes = createExtension({
  key: 'showNotes',
  prosemirrorPlugins: [
    new Plugin<NotesState>({
      key,
      state: {
        init: (_, { doc }) => ({ opened: new Map(), shown: markIn(doc, new Map()) }),
        apply(tr, value) {
          const change = tr.getMeta(key) as Change | undefined;
          if (!change && !tr.docChanged) return value;
          const opened = new Map(value.opened);
          if (tr.docChanged) for (const [id, one] of opened) opened.set(id, follow(one, tr));
          change?.(opened);
          return { opened, shown: markIn(tr.doc, opened) };
        },
      },
      appendTransaction: keepNotes,
      props: { decorations: (state) => key.getState(state)?.shown },
    }),
  ],
});

/**
 * The editor knows nothing of notes, and would lose some without a word: when two lines are joined, only the first one keeps what it has. When text becomes code, its words
 * cannot have any. And Enter at the beginning of a block leaves its note to the empty line above.
 */
function keepNotes(
  transactions: readonly Transaction[],
  { doc: before }: EditorState,
  { doc, tr }: EditorState,
): Transaction | null {
  const isTyped = (one: Transaction) =>
    one.docChanged && !isOutside(one) && !one.getMeta('history$');
  if (!transactions.every((one) => !one.docChanged || isTyped(one)) || before === doc) return null;
  const [had, has] = [findContents(before), findContents(doc)];
  const textOf = (from: Node, position: number | undefined) =>
    (position !== undefined && from.nodeAt(position)?.textContent) || '';
  const give = (position: number, note: string) => {
    const { attrs } = tr.doc.nodeAt(position)!;
    tr.setNodeMarkup(position, undefined, { ...attrs, note: note || undefined });
  };
  for (const [blockId, position] of had) {
    const old = before.nodeAt(position)!;
    const note = String(old.attrs.note ?? '');
    const now = has.get(blockId);
    if (now !== undefined && doc.nodeAt(now)?.type.spec.code && !old.type.spec.code) {
      const notes = old.isTextblock ? notesIn(before.resolve(position + 1)) : [];
      if (notes.length > 0) give(now, notes.map((one) => one.note).reduce(bothNotes, note));
      continue;
    }
    const text = old.isTextblock ? old.textContent : '';
    if (!note || !text.trim()) continue;
    if (now === undefined) {
      const joined = [...has].find(([id, at]) => {
        const first = had.has(id) ? textOf(before, had.get(id)) : null;
        return first !== null && textOf(doc, at) === first + text;
      });
      if (joined) give(joined[1], bothNotes(String(doc.nodeAt(joined[1])?.attrs.note ?? ''), note));
    } else if (textOf(doc, now) === '') {
      const moved = [...has].find(([id, at]) => !had.has(id) && textOf(doc, at) === text);
      if (!moved) continue;
      give(now, '');
      give(moved[1], note);
    }
  }
  return tr.docChanged ? tr : null;
}

function follow(note: OpenedNote, tr: Transaction): OpenedNote {
  const { words } = note;
  return {
    ...note,
    words: words && {
      ...words,
      from: tr.mapping.map(words.from, 1),
      to: tr.mapping.map(words.to, -1),
    },
    isOneStep: note.isOneStep && Boolean(tr.getMeta(key) ?? tr.getMeta('appendedTransaction')),
  };
}

function markIn(doc: Node, opened: ReadonlyMap<number, OpenedNote>): DecorationSet {
  const marks: Decoration[] = [];
  const begun = new Set<Id>();
  for (const [id, { blockId, isNew, words }] of opened) {
    if (isNew && !words) begun.add(blockId);
    if (!isNew || !words || words.from >= words.to) continue;
    marks.push(
      Decoration.inline(words.from, words.to, { class: 'note-open', 'data-note-open': String(id) }),
    );
  }
  for (const [blockId, position] of findContents(doc)) {
    if (!doc.nodeAt(position)?.attrs.note && !begun.has(blockId)) continue;
    marks.push(
      Decoration.widget(position, () => createDot(blockId), {
        side: -1,
        key: `note-${blockId}`,
        ignoreSelection: true,
        stopEvent: () => true,
      }),
    );
  }
  return marks.length > 0 ? DecorationSet.create(doc, marks) : DecorationSet.empty;
}

function createDot(blockId: Id): HTMLElement {
  const dot = document.createElement('button');
  dot.type = 'button';
  dot.className = DOT;
  dot.contentEditable = 'false';
  dot.dataset.noteOf = blockId;
  dot.setAttribute('aria-label', 'Note on this block');
  return dot;
}

/** As the stored text has them: a line break is a letter. */
const lettersIn = (doc: Node, from: number, to: number): string =>
  doc.textBetween(from, to, '', '\n');

/** How many letters of the stored block are before a position in its content. There is one more behind each cell of a table. */
function countLetters(content: Node, position: number): number {
  if (content.isTextblock) return lettersIn(content, 0, position).length;
  let count = 0;
  content.descendants((node, start) => {
    if (!node.isTextblock) return true;
    const inside = Math.min(position - start - 1, node.content.size);
    if (inside >= 0) count += lettersIn(node, 0, inside).length;
    if (position > start + node.nodeSize) count += 1;
    return false;
  });
  return count;
}

/** Some words in the way in which the stored text is asked for them. */
export function wordsAt(
  doc: Node,
  { from, to }: { from: number; to: number },
): Required<NotePlace> | null {
  const block = blockAround(doc.resolve(from));
  const start = findContents(doc).get(block?.blockId ?? '');
  if (!block || start === undefined) return null;
  return {
    blockId: block.blockId,
    words: {
      from: countLetters(block.content, from - start - 1),
      text: lettersIn(doc, from, to),
    },
  };
}

const noteAt = (node: Node | null | undefined): string =>
  String(node?.marks.find(({ type }) => type.name === 'note')?.attrs.stringValue ?? '');

interface NotedWords {
  from: number;
  to: number;
  note: string;
}

/** The notes on the words of one line of text, each with all of its pieces. */
function notesIn({ parent, pos, parentOffset }: ResolvedPos): NotedWords[] {
  const found: NotedWords[] = [];
  parent.forEach((node, offset) => {
    const from = pos - parentOffset + offset;
    const note = noteAt(node);
    const last = found.at(-1);
    if (last?.note === note && last.to === from) last.to += node.nodeSize;
    else found.push({ from, to: from + node.nodeSize, note });
  });
  return found.filter(({ note }) => note);
}

/** The block around a position, and its content. */
function blockAround($position: ResolvedPos): { blockId: Id; content: Node } | null {
  for (let { depth } = $position; depth > 0; depth--) {
    const node = $position.node(depth);
    if (node.type.name === 'blockContainer')
      return { blockId: node.attrs.id as Id, content: node.firstChild! };
  }
  return null;
}

/** What somebody has chosen to note something on. */
type Target = { blockId: Id; words: { from: number; to: number } | null; note: string };

/**
 * The note of the words that are selected. When only some of them have one, it is that one, so nothing is ever overwritten. Code and pictures have no words for a note, and with
 * nothing selected, nobody has chosen any: then it is that of the block. Null for several blocks, because a note belongs to one place.
 */
function targetAt({ doc, selection }: DocumentEditor['prosemirrorState']): Target | null {
  const { $from, $to, empty } = selection;
  const block = blockAround($from) ?? blockAround(doc.resolve(Math.min($from.pos + 1, $to.pos)));
  if (!block) return null;
  const { blockId, content } = block;
  const ofBlock = { blockId, words: null, note: String(content.attrs.note ?? '') };
  if (!(selection instanceof TextSelection)) return ofBlock;
  if (!$from.sameParent($to)) return null;
  const noted = notesIn($from).find(({ from, to }) =>
    empty ? from <= $from.pos && to >= $from.pos : from < $to.pos && to > $from.pos,
  );
  if (noted) return { blockId, words: noted, note: noted.note };
  if (empty || $from.parent.type.spec.code) return ofBlock;
  const text = doc.textBetween($from.pos, $to.pos);
  if (!text.trim()) return null;
  const from = $from.pos + text.length - text.trimStart().length;
  const to = $to.pos - (text.length - text.trimEnd().length);
  return { blockId, words: { from, to }, note: '' };
}

/** What can be done with the selection: “Add note”, or “Open note” when there is one. Null when it can have none. */
export const noteLabel = (editor: DocumentEditor): string | null => {
  const target = targetAt(editor.prosemirrorState);
  return target && (target.note ? 'Open note' : 'Add note');
};

interface Options {
  /** Saves the text at once, also when the editor is gone. */
  save: () => void;
  steps: Pick<TextSteps, 'linkWords' | 'makeConcept'>;
}

let nextId = 0;

/** Opens the notes of one editor. All changes go through the editor, so that Ctrl+Z takes them back together with the text. */
export function createNotes(editor: DocumentEditor, options: Options) {
  let close = () => {};
  const view = (): EditorView => editor.prosemirrorView;

  const open = ({ blockId, words, note }: Target, isWriting: boolean, element?: Element) => {
    const id = ++nextId;
    const { doc } = editor.prosemirrorState;
    const text = words ? lettersIn(doc, words.from, words.to) : '';
    change((opened) => {
      for (const old of [...opened.keys()].slice(0, -REMEMBERED)) opened.delete(old);
      opened.set(id, {
        blockId,
        words: words && { from: words.from, to: words.to, text },
        last: note,
        others: '',
        isOneStep: false,
        isNew: !note,
      });
    });
    if (words && isWriting) {
      // The bar for what is selected goes, and the cursor is there again afterwards.
      editor.transact((tr) => tr.setSelection(TextSelection.create(tr.doc, words.to)));
    }
    const isInLink = words && doc.rangeHasMark(words.from, words.to, doc.type.schema.marks.link!);
    close = openNote({
      anchor: () => elementsOf(id, element),
      value: note,
      label: words ? `Note on “${text.slice(0, 60)}”` : 'Note on this block',
      isWriting,
      readOnly: !editor.isEditable,
      onChange: (value) => write(id, value),
      ...(words && !isInLink && editor.isEditable && { onPoint: () => point(id) }),
      onClose: () =>
        change((opened) => {
          const one = opened.get(id);
          if (one?.isNew) opened.set(id, { ...one, isNew: false });
        }),
    });
  };

  const change = (edit: Change) => editor.transact((tr) => void tr.setMeta(key, edit));

  /** The editor draws them anew with every change of the note. */
  const elementsOf = (id: number, element?: Element): Element[] => {
    if (element?.isConnected) return [element];
    const dom = editor.domElement;
    const note = key.getState(editor.prosemirrorState)?.opened.get(id);
    if (!dom || !note) return [];
    if (!note.words) {
      const dot = dom.querySelector(`.${DOT}[data-note-of="${CSS.escape(note.blockId)}"]`);
      const block = dom.querySelector(
        `.bn-block-outer[data-id="${CSS.escape(note.blockId)}"] .bn-block-content`,
      );
      return [dot ?? block].flatMap((one) => one ?? []);
    }
    const marked = [...dom.querySelectorAll(`[data-note-open="${id}"]`)];
    if (marked.length > 0) return marked;
    const { from, to } = note.words;
    return [...dom.querySelectorAll(WORDS)].filter((one) => {
      const position = view().posAtDOM(one, 0);
      return position >= from && position < to;
    });
  };

  const write = (id: number, value: string) => {
    const note = key.getState(editor.prosemirrorState)?.opened.get(id);
    if (note) editor.transact((tr) => writeNoteIn(tr, id, note, value));
    options.save();
  };

  /** The words of a note and what it says, as the text is right now. */
  const wordsNow = (id: number): (Target & { words: object }) | null => {
    const { doc } = editor.prosemirrorState;
    const note = key.getState(editor.prosemirrorState)?.opened.get(id);
    const words = note && placeOf(doc, note);
    return words ? { blockId: note.blockId, words, note: noteAt(doc.nodeAt(words.from)) } : null;
  };

  /** Asks for the concept to which the words of a note lead from now on. */
  const point = (id: number) => {
    const target = wordsNow(id);
    if (!target) return;
    const { from, to } = target.words;
    const { left, bottom } = view().coordsAtPos(from);
    openConceptPicker(
      { x: left, y: bottom },
      {
        words: lettersIn(editor.prosemirrorState.doc, from, to),
        onChosen: (conceptId) => lead(id, (words) => options.steps.linkWords(words, conceptId)),
        onNew: (name) =>
          lead(id, (words, note) => {
            options.steps.makeConcept(words, name, note);
            toast({
              title: `Made the concept “${onOneLine(name).slice(0, 60)}”`,
              action: { label: 'Undo', onClick: undoHandle() },
            });
          }),
        onEscape: () => {
          const now = wordsNow(id);
          if (now) open(now, true);
        },
      },
    );
  };

  /** Makes a link of the words of a note. They are looked for in the text as it is stored. */
  const lead = (id: number, run: (words: Required<NotePlace>, note: string) => void) => {
    const target = wordsNow(id);
    if (!target) return;
    const { words: place, note } = target;
    const { doc } = editor.prosemirrorState;
    editor.transact((tr) => {
      // Within the link, the editor would offer to change it, in a bar above the text.
      const $end = tr.doc.resolve(place.to);
      const isLast = $end.parentOffset === $end.parent.content.size;
      const beside = isLast ? Math.max($end.start(), place.from - 1) : place.to + 1;
      tr.setSelection(TextSelection.create(tr.doc, beside));
    });
    options.save();
    const words = wordsAt(doc, place);
    if (words) run(words, note);
    editor.focus();
  };

  return {
    /** The mouse is on something. Words and ● show their note after a moment. */
    hover: (element: EventTarget | null) => {
      const target = element instanceof Element && targetOf(editor, element);
      if (target) open(target, false, target.element);
    },
    /** True when it was ●. */
    click: (element: EventTarget | null): boolean => {
      const dot = element instanceof Element && element.closest(`.${DOT}`);
      const target = dot && targetOf(editor, dot);
      if (target) open(target, true);
      return Boolean(target);
    },
    /** Of what is selected. */
    openSelected: () => {
      const target = targetAt(editor.prosemirrorState);
      if (target) open(target, true);
    },
    /** Of a whole block. */
    openBlock: (blockId: Id) => {
      const target = targetOfBlock(editor, blockId);
      if (target) open(target, true);
    },
    close: () => close(),
  };
}

type EditorNotes = ReturnType<typeof createNotes>;

/** For the buttons around the editor. */
export const NotesContext = createContext<EditorNotes | null>(null);

function targetOfBlock(editor: DocumentEditor, blockId: Id): Target | null {
  const { doc } = editor.prosemirrorState;
  const position = findContents(doc).get(blockId);
  const content = position === undefined ? null : doc.nodeAt(position);
  return content && { blockId, words: null, note: String(content.attrs.note ?? '') };
}

function targetOf(
  editor: DocumentEditor,
  element: Element,
): (Target & { element: Element }) | null {
  const dot = element.closest<HTMLElement>(`.${DOT}`);
  if (dot) {
    const target = targetOfBlock(editor, dot.dataset.noteOf ?? '');
    return target && { ...target, element: dot };
  }
  const words = element.closest(WORDS);
  if (!words || !editor.domElement?.contains(words)) return null;
  const $position = editor.prosemirrorState.doc.resolve(editor.prosemirrorView.posAtDOM(words, 0));
  const noted = notesIn($position).find(
    ({ from, to }) => from <= $position.pos && to > $position.pos,
  );
  const block = blockAround($position);
  return (
    (noted &&
      block && { blockId: block.blockId, words: noted, note: noted.note, element: words }) ??
    null
  );
}

/** Where the words are now. What came from elsewhere can have replaced them by the same words. */
function placeOf(
  doc: Node,
  { blockId, words, last }: OpenedNote,
): { from: number; to: number } | null {
  if (!words) return null;
  const { from, to, text } = words;
  const isThere = from < to && (last === '' || holds(doc, from, to, last));
  if (isThere) return { from, to };
  const start = findContents(doc).get(blockId);
  const content = start === undefined ? null : doc.nodeAt(start);
  if (!content || start === undefined) return null;
  const found: { from: number; to: number }[] = [];
  content.descendants((node, offset) => {
    if (!node.isTextblock) return true;
    const $inside = doc.resolve(start + 1 + offset + 1);
    if (last) found.push(...notesIn($inside).filter(({ note }) => note === last));
    return false;
  });
  if (content.isTextblock) {
    if (last) found.push(...notesIn(doc.resolve(start + 1)).filter(({ note }) => note === last));
    const at = lettersIn(content, 0, content.content.size).indexOf(text);
    if (found.length === 0 && at >= 0)
      found.push({ from: start + 1 + at, to: start + 1 + at + text.length });
  }
  return found.length === 1 ? found[0]! : null;
}

function holds(doc: Node, from: number, to: number, note: string): boolean {
  let isSame = true;
  doc.nodesBetween(from, to, (node) => {
    if (node.isText && noteAt(node) !== note) isSame = false;
  });
  return isSame;
}

const linesNotIn = (note: string, other: string): string => {
  const known = new Set(other.split('\n'));
  return note
    .split('\n')
    .filter((line) => !known.has(line))
    .join('\n');
};

function writeNoteIn(tr: Transaction, id: number, note: OpenedNote, value: string): void {
  const { doc } = tr;
  const place = placeOf(doc, note);
  const start = findContents(doc).get(note.blockId);
  const block = start === undefined ? null : doc.nodeAt(start);
  const present = place ? noteAt(doc.nodeAt(place.from)) : String(block?.attrs.note ?? '');
  let { others } = note;
  // Somebody has written into the same note elsewhere. That stays, below what is written here.
  const isOfOthers = present !== note.last && present !== value && (place || !note.words);
  if (isOfOthers) others = bothNotes(others, linesNotIn(present, note.last));
  const next = value || others ? bothNotes(value, others) : '';

  // All that is written in one go is one step for Ctrl+Z.
  if (note.isOneStep) tr.setMeta('appendedTransaction', tr);
  else closeHistory(tr);

  if (place) {
    const mark = doc.type.schema.marks.note!;
    tr.removeMark(place.from, place.to, mark);
    if (next) tr.addMark(place.from, place.to, mark.create({ stringValue: next }));
  } else if (start !== undefined && block) {
    // The words are gone, and what was written about them must not be.
    const kept = note.words ? bothNotes(present, next) : next;
    tr.setNodeMarkup(start, undefined, { ...block.attrs, note: kept || undefined });
  }
  tr.setMeta(key, ((opened) => {
    const now = opened.get(id);
    if (now) opened.set(id, { ...now, last: next, others, isOneStep: true });
  }) satisfies Change);
}
