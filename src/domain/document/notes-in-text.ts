import type { Id } from '../entities/common';
import type { DocBlock, DocInline, DocText } from '../entities/document';
import { joinContent } from './pieces';
import { isTable, notesOf } from './plain-text';
import { isSameContent } from './same-content';

/** The note of each letter. */
type Notes = (string | undefined)[];

/** Changes every piece of text in a block itself, in order. `between` is called after each cell of a table. */
function mapTexts(
  block: DocBlock,
  change: (item: DocText) => DocText[],
  between: () => void = () => {},
): DocBlock {
  const { content } = block;
  const inLine = (items: readonly DocInline[]): DocInline[] =>
    items.flatMap((item): DocInline[] => {
      if (item.type === 'text') return change(item);
      return item.content ? [{ ...item, content: item.content.flatMap(change) }] : [item];
    });
  if (!isTable(content))
    return Array.isArray(content) ? { ...block, content: inLine(content) } : block;
  const rows = content.rows.map((row) => ({
    ...row,
    cells: row.cells.map((cell) => {
      const next = Array.isArray(cell) ? inLine(cell) : { ...cell, content: inLine(cell.content) };
      between();
      return next;
    }),
  }));
  return { ...block, content: { ...content, rows } };
}

/** All words of a block in a row, with a sign behind each cell that nobody can type, so that no words are found across two of them. */
function lettersOf(block: DocBlock): { text: string; notes: Notes } {
  let text = '';
  const notes: Notes = [];
  mapTexts(
    block,
    (item) => {
      text += item.text;
      for (let index = 0; index < item.text.length; index++) notes.push(item.styles.note);
      return [item];
    },
    () => {
      text += '\0';
      notes.push(undefined);
    },
  );
  return { text, notes };
}

const withStyle = ({ note: _, ...styles }: DocText['styles'], note?: string): DocText['styles'] =>
  note ? { ...styles, note } : styles;

/** The block with these notes on its letters. */
function withLetterNotes(block: DocBlock, notes: Notes): DocBlock {
  let at = 0;
  const next = mapTexts(
    block,
    (item) => {
      const pieces: DocText[] = [];
      let from = 0;
      for (let index = 1; index <= item.text.length; index++) {
        if (index < item.text.length && notes[at + index] === notes[at + from]) continue;
        const styles = withStyle(item.styles, notes[at + from]);
        pieces.push({ ...item, text: item.text.slice(from, index), styles });
        from = index;
      }
      at += item.text.length;
      return pieces;
    },
    () => {
      at += 1;
    },
  );
  return { ...next, content: joinContent(next.content) } as DocBlock;
}

const withBlockNote = (block: DocBlock, note: unknown): DocBlock => {
  const { note: _, ...props } = block.props;
  return { ...block, props: note ? { ...props, note: String(note) } : props };
};

/** A block as it would be if nobody had ever noted anything on it or on what is inside of it. */
export function withoutNotes(block: DocBlock): DocBlock {
  const plain = mapTexts(block, (item) => [{ ...item, styles: withStyle(item.styles) }]);
  const content = joinContent(plain.content);
  return {
    ...withBlockNote(plain, undefined),
    ...(content && { content }),
    children: block.children.map(withoutNotes),
  };
}

export const hasNotes = (blocks: readonly DocBlock[]): boolean =>
  blocks.some((block) => notesOf(block).length > 0 || hasNotes(block.children));

/** Both have written something else on the same place, and nothing of that may be lost. */
export const bothNotes = (mine: string, theirs: string): string =>
  [...new Set([mine, theirs].flatMap((note) => (note ? [note] : [])))].join('\n');

/** What one place has after one side has turned `before` into `mine`, and the other one into `theirs`. */
function chooseNote(
  before: string | undefined,
  mine: string | undefined,
  theirs: string | undefined,
): string | undefined {
  if (mine === before || mine === theirs) return theirs;
  // Whoever takes a note away has not seen what the other one has written since.
  if (theirs === before || !theirs) return mine;
  return mine ? bothNotes(mine, theirs) : theirs;
}

const isOnce = (text: string, words: string): boolean => {
  const first = text.indexOf(words);
  return first >= 0 && text.indexOf(words, first + 1) < 0;
};

/** In how many places a note is. */
const runsOf = (notes: Notes, note: string | undefined): number =>
  note === undefined
    ? 0
    : notes.filter((one, index) => one === note && notes[index - 1] !== note).length;

/**
 * Brings what has changed between the notes of `base` and `noted`, which are the same apart from that, into the block `text`, in which the words can be others. Null when a note
 * that somebody has written has no place there.
 */
function bringNotes(base: DocBlock, noted: DocBlock, text: DocBlock): DocBlock | null {
  const [before, mine, theirs] = [base, noted, text].map(lettersOf) as [
    ReturnType<typeof lettersOf>,
    ReturnType<typeof lettersOf>,
    ReturnType<typeof lettersOf>,
  ];
  const length = Math.min(before.text.length, theirs.text.length);
  let start = 0;
  while (start < length && before.text[start] === theirs.text[start]) start++;
  let end = 0;
  while (end < length - start && before.text.at(-1 - end) === theirs.text.at(-1 - end)) end++;
  const shift = theirs.text.length - before.text.length;
  const notes = [...theirs.notes];

  /** Where these letters are in the other text. */
  const placeOf = (from: number, to: number): number | null => {
    if (to <= start) return from;
    if (from >= before.text.length - end) return from + shift;
    const words = before.text.slice(from, to);
    // Words that are there several times could be the wrong ones.
    return isOnce(before.text, words) && isOnce(theirs.text, words)
      ? theirs.text.indexOf(words)
      : null;
  };

  for (let from = 0; from < before.notes.length;) {
    const [old, now] = [before.notes[from], mine.notes[from]];
    let to = from + 1;
    while (to < before.notes.length && before.notes[to] === old && mine.notes[to] === now) to++;
    const place = old === now ? null : placeOf(from, to);
    if (place !== null) {
      for (let index = 0; index < to - from; index++) {
        notes[place + index] = chooseNote(old, now, theirs.notes[place + index]);
      }
    } else if (old !== now) {
      // Somebody has written within the words, and they are still known by their note.
      const isKnown = runsOf(before.notes, old) === 1 && runsOf(theirs.notes, old) === 1;
      if (isKnown) {
        theirs.notes.forEach((note, index) => {
          if (note === old) notes[index] = now;
        });
      } else if (now || runsOf(theirs.notes, old) > 0) return null;
    }
    from = to;
  }
  const note = chooseNote(
    asNote(base.props.note),
    asNote(noted.props.note),
    asNote(text.props.note),
  );
  return withBlockNote(withLetterNotes(text, notes), note);
}

const asNote = (note: unknown): string | undefined => (note ? String(note) : undefined);

const allOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allOf(block.children)]);

/**
 * Two versions of a block of which one has changed nothing but notes, in it or in what is inside of it: then one block can have everything. Null when that is not so, or when
 * a note would have no place.
 */
export function mergeNotes(base: DocBlock, mine: DocBlock, theirs: DocBlock): DocBlock | null {
  const plain = withoutNotes(base);
  let [noted, text] = [mine, theirs];
  if (!isSameContent(withoutNotes(mine), plain)) {
    if (!isSameContent(withoutNotes(theirs), plain)) return null;
    [noted, text] = [theirs, mine];
  }
  const before = new Map(allOf([base]).map((block) => [block.id, block]));
  const changed = new Map(
    allOf([noted])
      .filter((block) => {
        const old = before.get(block.id);
        const alone = (it: DocBlock | undefined) => it && { ...it, children: [] };
        return !isSameContent(alone(block), alone(old));
      })
      .map((block) => [block.id, block]),
  );
  let isComplete = true;
  const visit = (block: DocBlock): DocBlock => {
    const children = block.children.map(visit);
    const own = changed.get(block.id);
    changed.delete(block.id);
    const result = own ? bringNotes(before.get(block.id)!, own, block) : block;
    if (!result) isComplete = false;
    return { ...(result ?? block), children };
  };
  const merged = visit(text);
  // What is left was deleted on the other side. Only a note that was taken away is not missed there.
  const isMissed = [...changed.values()].some((block) => {
    const had = notesOf(before.get(block.id)!);
    return notesOf(block).some((note) => !had.includes(note));
  });
  return isComplete && !isMissed ? merged : null;
}

/** What a note is on: some letters of a block, counted through all of its text, or the whole block. */
export interface NotePlace {
  blockId: Id;
  words?: { from: number; text: string };
}

/**
 * The text with this note at a place. Empty: without one. When the words are not there any more, the note is put on their block, together with what that has, because it must not
 * get lost. Without the block, nothing changes.
 */
export function withNoteAt(
  blocks: readonly DocBlock[],
  place: NotePlace,
  note: string,
): readonly DocBlock[] {
  return editBlock(blocks, place.blockId, (block) => withNoteOn(block, place, note));
}

/** Changes one block, wherever it is. The same list when it is not there. */
function editBlock(
  blocks: readonly DocBlock[],
  id: Id,
  edit: (block: DocBlock) => DocBlock,
): readonly DocBlock[] {
  const index = blocks.findIndex((block) => block.id === id);
  if (index >= 0) return blocks.with(index, edit(blocks[index]!));
  let isChanged = false;
  const next = blocks.map((block) => {
    const children = isChanged ? block.children : editBlock(block.children, id, edit);
    if (children === block.children) return block;
    isChanged = true;
    return { ...block, children: [...children] };
  });
  return isChanged ? next : blocks;
}

/** The words lead to `href` now, and their note is gone, because it has become something else. Nothing changes when they are not there any more. */
export const withLinkAt = (
  blocks: readonly DocBlock[],
  { blockId, words }: Required<NotePlace>,
  href: string,
): readonly DocBlock[] =>
  editBlock(blocks, blockId, (block) => {
    const { text } = lettersOf(block);
    const start = text.startsWith(words.text, words.from) ? words.from : text.indexOf(words.text);
    if (start < 0) return block;
    let at = 0;
    const inLine = (items: readonly DocInline[]): DocInline[] => {
      const result: DocInline[] = [];
      for (const item of items) {
        const pieces = item.type === 'text' ? [item] : (item.content ?? []);
        const length = pieces.reduce((sum, piece) => sum + piece.text.length, 0);
        const [from, to] = [start - at, start + words.text.length - at];
        at += length;
        if (item.type !== 'text' || to <= 0 || from >= length) {
          result.push(item);
          continue;
        }
        const cut = (first: number, last: number) => ({
          ...item,
          text: item.text.slice(first, last),
        });
        const { note: _, code: __, ...styles } = item.styles;
        const inside = { ...cut(Math.max(0, from), to), styles };
        if (from > 0) result.push(cut(0, from));
        const last = result.at(-1);
        // Words of which some are bold are still one link.
        if (from < 0 && last?.type === 'link' && last.href === href) last.content.push(inside);
        else result.push({ type: 'link', href, content: [inside] });
        if (to < length) result.push(cut(to, length));
      }
      return result;
    };
    const { content } = block;
    if (!isTable(content)) return { ...block, content: inLine(content ?? []) };
    const rows = content.rows.map((row) => ({
      ...row,
      cells: row.cells.map((cell) => {
        const next = Array.isArray(cell)
          ? inLine(cell)
          : { ...cell, content: inLine(cell.content) };
        // The sign behind each cell.
        at += 1;
        return next;
      }),
    }));
    return { ...block, content: { ...content, rows } };
  });

function withNoteOn(block: DocBlock, { words }: NotePlace, note: string): DocBlock {
  if (!words) return withBlockNote(block, note);
  const { text, notes } = lettersOf(block);
  const from = text.startsWith(words.text, words.from) ? words.from : text.indexOf(words.text);
  if (from < 0) {
    return note ? withBlockNote(block, bothNotes(String(block.props.note ?? ''), note)) : block;
  }
  return withLetterNotes(block, notes.fill(note || undefined, from, from + words.text.length));
}
