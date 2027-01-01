import { baseKeymap, chainCommands, toggleMark } from '@tiptap/pm/commands';
import { history, redo, undo } from '@tiptap/pm/history';
import { InputRule, inputRules, undoInputRule } from '@tiptap/pm/inputrules';
import { keymap } from '@tiptap/pm/keymap';
import type { Fragment } from '@tiptap/pm/model';
import { Schema, Slice, type MarkType, type Node } from '@tiptap/pm/model';
import { EditorState, Plugin, TextSelection, type Command } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { readNote, writeNote, type DocInline, type DocLink, type NoteLine } from '@/domain';
import { isLink } from './NoteText';

/** What can be written in a note, and nothing else: whatever is pasted becomes lines of these. */
const schema = new Schema({
  nodes: {
    doc: { content: 'line+' },
    line: {
      content: 'text*',
      attrs: { kind: { default: 'text' }, number: { default: 1 } },
      parseDOM: [
        {
          tag: 'p[data-kind]',
          getAttrs: ({ dataset }) => ({
            kind: dataset.kind,
            number: Number(dataset.number ?? 1),
          }),
        },
        {
          tag: 'li',
          getAttrs: ({ parentElement }) => ({
            kind: parentElement?.tagName === 'OL' ? 'number' : 'bullet',
          }),
        },
        { tag: 'p, div, h1, h2, h3, h4, h5, h6, blockquote, pre, tr' },
      ],
      toDOM: ({ attrs: { kind, number } }) => [
        'p',
        { 'data-kind': String(kind), ...(kind === 'number' && { 'data-number': String(number) }) },
        0,
      ],
    },
    text: {},
  },
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (element) => {
            const href = element.getAttribute('href') ?? '';
            return isLink(href) && { href };
          },
        },
      ],
      toDOM: ({ attrs }) => ['a', { href: String(attrs.href) }, 0],
    },
    bold: {
      parseDOM: [
        // Google wraps everything that is copied in one that is not bold.
        { tag: 'b', getAttrs: ({ style }) => style.fontWeight !== 'normal' && null },
        { tag: 'strong' },
      ],
      toDOM: () => ['strong', 0],
    },
    italic: { parseDOM: [{ tag: 'i, em' }], toDOM: () => ['em', 0] },
    code: { excludes: '_', code: true, parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
  },
});
const { line } = schema.nodes as { line: NonNullable<typeof schema.nodes.line> };
const { link, bold, italic, code } = schema.marks as Record<
  'link' | 'bold' | 'italic' | 'code',
  MarkType
>;

function toNode(note: string): Node {
  const lines = readNote(note).map(({ kind, number = 1, content }) => {
    const pieces = content.flatMap((item) => {
      const isIn = item.type === 'link' && isLink(item.href);
      return (item.type === 'link' ? item.content : [item])
        .filter(({ text }) => text)
        .map(({ text, styles }) =>
          schema.text(text, [
            ...(isIn && !styles.code ? [link.create({ href: item.href })] : []),
            ...(styles.bold ? [bold.create()] : []),
            ...(styles.italic ? [italic.create()] : []),
            ...(styles.code ? [code.create()] : []),
          ]),
        );
    });
    return line.create({ kind, number }, pieces);
  });
  return schema.nodes.doc.create(null, lines);
}

const linesIn = (fragment: Fragment): NoteLine[] =>
  fragment.content.map(({ attrs, content }) => ({
    kind: attrs.kind as NoteLine['kind'],
    number: Number(attrs.number),
    content: content.content.reduce<DocInline[]>((items, { text = '', marks }) => {
      const has = (type: MarkType) => marks.some((mark) => mark.type === type);
      const piece = {
        type: 'text' as const,
        text,
        styles: {
          ...(has(bold) && { bold: true }),
          ...(has(italic) && { italic: true }),
          ...(has(code) && { code: true }),
        },
      };
      const href = marks.find((mark) => mark.type === link)?.attrs.href as string | undefined;
      const last = items.at(-1);
      if (href === undefined) items.push(piece);
      else if (last?.type === 'link' && last.href === href) last.content.push(piece);
      else items.push({ type: 'link', href, content: [piece] } satisfies DocLink);
      return items;
    }, []),
  }));

/** The lines that are selected, each with where it starts. */
function selectedLines({ doc, selection: { from, to } }: EditorState): [Node, number][] {
  const found: [Node, number][] = [];
  doc.nodesBetween(from, to, (node, position) => void found.push([node, position]));
  return found.filter(([node]) => node.type === line);
}

/** Makes the selected lines points of a list, or ordinary ones when all of them are points already. */
const toggleList =
  (kind: 'bullet' | 'number'): Command =>
  (state, dispatch) => {
    const lines = selectedLines(state);
    const isList = lines.every(([node]) => node.attrs.kind === kind);
    const { tr } = state;
    for (const [, position] of lines)
      tr.setNodeMarkup(position, line, { kind: isList ? 'text' : kind, number: 1 });
    dispatch?.(tr.scrollIntoView());
    return true;
  };

const newLine =
  (endsList: boolean): Command =>
  (state, dispatch) => {
    const { attrs, content } = state.selection.$from.parent;
    const isList = attrs.kind !== 'text';
    const { tr } = state;
    // Enter in an empty point leaves the list.
    if (isList && content.size === 0 && state.selection.empty) {
      tr.setNodeMarkup(state.selection.$from.before(), line, { kind: 'text', number: 1 });
    } else {
      tr.deleteSelection();
      const next = endsList ? { kind: 'text', number: 1 } : attrs;
      tr.split(tr.selection.from, 1, [{ type: line, attrs: next }]);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };

/** Backspace at the beginning of a point takes its sign away, and not the line break before it. */
const leaveList: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.parent.attrs.kind === 'text') return false;
  dispatch?.(state.tr.setNodeMarkup($from.before(), line, { kind: 'text', number: 1 }));
  return true;
};

const listRule = (pattern: RegExp, kind: 'bullet' | 'number') =>
  new InputRule(pattern, ({ tr }, match, start, end) => {
    const number = Number(match[1] ?? 1);
    return tr
      .delete(start, end)
      .setNodeMarkup(tr.doc.resolve(start).before(), line, { kind, number });
  });

const markRule = (pattern: RegExp, type: MarkType) =>
  new InputRule(pattern, (state, [, words = '', href], start, end) => {
    const attrs = type === link ? { href } : null;
    if (type === link && !isLink(href ?? '')) return null;
    const marks = type.create(attrs).addToSet(state.doc.resolve(start).marks());
    return state.tr.replaceWith(start, end, schema.text(words, marks)).removeStoredMark(type);
  });

/** The numbers of a list follow each other, whatever is added and removed. */
const numbers = new Plugin({
  appendTransaction: (_, before, { doc, tr }) => {
    if (before.doc === doc) return null;
    let last = 0;
    doc.forEach((node, position) => {
      const { kind, number } = node.attrs;
      const right = kind !== 'number' ? 0 : last > 0 ? last + 1 : Number(number);
      if (kind === 'number' && number !== right)
        tr.setNodeMarkup(position, line, { kind, number: right });
      last = right;
    });
    return tr.docChanged ? tr : null;
  },
});

/** A paragraph in a point would be a line of its own, below an empty point. */
function unwrapPoints(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  for (const inner of body.querySelectorAll('li > p, li > div'))
    inner.replaceWith(...inner.childNodes);
  for (const pause of body.querySelectorAll('br')) pause.replaceWith('\n');
  return body.innerHTML;
}

const isAddress = (text: string): boolean => /^(https?:\/\/|mailto:)\S+$/.test(text);

export interface NoteState {
  isBold: boolean;
  isItalic: boolean;
  isList: boolean;
}

export const NOTE_COMMANDS = {
  bold: toggleMark(bold),
  italic: toggleMark(italic),
  list: toggleList('bullet'),
} satisfies Record<string, Command>;

/** A note that can be written. It looks the same while it is only shown, so nothing moves when somebody clicks into it. */
export function createNoteView(
  parent: HTMLElement,
  note: string,
  {
    label,
    isEditable,
    onChange,
    onState,
  }: {
    label: string;
    isEditable: () => boolean;
    onChange: (note: string) => void;
    onState: (state: NoteState) => void;
  },
): EditorView {
  const report = (state: EditorState) => {
    const { from, to, empty, $from } = state.selection;
    const isOn = (type: MarkType) =>
      empty
        ? type.isInSet(state.storedMarks ?? $from.marks()) !== undefined
        : state.doc.rangeHasMark(from, to, type);
    onState({
      isBold: isOn(bold),
      isItalic: isOn(italic),
      isList: selectedLines(state).every(([node]) => node.attrs.kind === 'bullet'),
    });
  };
  const view: EditorView = new EditorView(
    { mount: parent },
    {
      state: EditorState.create({
        doc: toNode(note),
        plugins: [
          inputRules({
            rules: [
              listRule(/^[-*] $/, 'bullet'),
              listRule(/^(\d{1,9})\. $/, 'number'),
              markRule(/(?<!\*)\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, bold),
              markRule(/(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*$/, italic),
              markRule(/(?<!`)`([^`]+)`$/, code),
              markRule(/\[([^[\]]+)\]\((\S+)\)$/, link),
            ],
          }),
          keymap({
            'Mod-b': NOTE_COMMANDS.bold,
            'Mod-i': NOTE_COMMANDS.italic,
            'Mod-e': toggleMark(code),
            'Mod-Shift-8': toggleList('bullet'),
            'Mod-Shift-7': toggleList('number'),
            'Mod-z': undo,
            'Mod-y': redo,
            'Mod-Shift-z': redo,
            Enter: newLine(false),
            'Shift-Enter': newLine(true),
            Backspace: chainCommands(undoInputRule, leaveList),
          }),
          keymap(baseKeymap),
          history(),
          numbers,
        ],
      }),
      editable: isEditable,
      attributes: (state): Record<string, string> => ({
        class: 'note-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'aria-readonly': String(!isEditable()),
        ...(state.doc.childCount === 1 &&
          state.doc.firstChild!.content.size === 0 &&
          state.doc.firstChild!.attrs.kind === 'text' && { 'data-empty': 'true' }),
      }),
      transformPastedHTML: unwrapPoints,
      clipboardTextParser: (text) => new Slice(toNode(text.trimEnd()).content, 1, 1),
      clipboardTextSerializer: ({ content }) =>
        content.firstChild?.type === line
          ? writeNote(linesIn(content))
          : content.textBetween(0, content.size),
      handlePaste: (target, event, slice) => {
        const { $from } = target.state.selection;
        // The first of several lines would leave its sign behind, because it goes on in the line that is there.
        const isEmpty = target.state.selection.empty && $from.parent.content.size === 0;
        if (isEmpty && slice.content.firstChild?.type === line) {
          const { tr } = target.state;
          const start = $from.before();
          tr.replaceWith(start, $from.after(), slice.content);
          const end = tr.doc.resolve(start + slice.content.size - 1);
          target.dispatch(tr.setSelection(TextSelection.near(end, -1)).scrollIntoView());
          return true;
        }
        const address = event.clipboardData?.getData('text/plain').trim() ?? '';
        const { from, to, empty } = target.state.selection;
        if (empty || !isAddress(address)) return false;
        target.dispatch(target.state.tr.addMark(from, to, link.create({ href: address })));
        return true;
      },
      dispatchTransaction: (tr) => {
        const state = view.state.apply(tr);
        view.updateState(state);
        report(state);
        if (tr.docChanged) onChange(writeNote(linesIn(state.doc.content)));
      },
    },
  );
  return view;
}

/** Puts the cursor behind the last word. */
export function focusAtEnd(view: EditorView): void {
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
  view.focus();
}
