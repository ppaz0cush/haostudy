import type { DocBlock, DocInline, DocText } from '../entities/document';
import { joinContent } from './pieces';
import { isTable } from './plain-text';
import { isSameContent } from './same-content';

/** A letter with everything that is on it. */
interface Letter {
  letter: string;
  styles: DocText['styles'];
  href: string | undefined;
}

function lettersOf({ content }: DocBlock): Letter[] | null {
  if (content === undefined || isTable(content)) return null;
  return content.flatMap((item) => {
    const [texts, href] = item.type === 'link' ? [item.content, item.href] : [[item], undefined];
    return texts.flatMap(({ text, styles }) =>
      text.split('').map((letter) => ({ letter, styles, href })),
    );
  });
}

function contentOf(letters: readonly Letter[]): DocBlock['content'] {
  const content: DocInline[] = [];
  for (const { letter: text, styles, href } of letters) {
    const piece: DocText = { type: 'text', text, styles };
    const last = content.at(-1);
    if (href === undefined) content.push(piece);
    else if (last?.type === 'link' && last.href === href) last.content.push(piece);
    else content.push({ type: 'link', href, content: [piece] });
  }
  return joinContent(content);
}

const isMarkedAlike = (a: Letter, b: Letter): boolean =>
  a.href === b.href && isSameContent(a.styles, b.styles);

/**
 * Brings what has changed between `base` and `marked`, which have the same words, to the same words in `text`. Null when they are different, or when they look different there by now.
 */
function bringMarks(base: DocBlock, marked: DocBlock, text: DocBlock): DocBlock | null {
  const [before, after, letters] = [lettersOf(base), lettersOf(marked), lettersOf(text)];
  if (!before || !after || !letters || before.length !== after.length) return null;
  if (before.some(({ letter }, index) => letter !== after[index]!.letter)) return null;
  if (!isSameContent({ ...marked, content: [] }, { ...base, content: [] })) return null;

  const isSame = (index: number, place: number) => before[index]!.letter === letters[place]!.letter;
  const length = Math.min(before.length, letters.length);
  let start = 0;
  while (start < length && isSame(start, start)) start++;
  const shift = letters.length - before.length;
  let end = before.length;
  while (end > start && end + shift > start && isSame(end - 1, end - 1 + shift)) end--;

  // "cached " before "cache" could also be "ached c" behind its first letter. It begins where a word does.
  const longer = shift > 0 ? letters : before;
  const isWordStart = (at: number) => at === 0 || /\s/.test(before[at - 1]!.letter);
  let back = 0;
  if (end + Math.min(shift, 0) === start) {
    while (
      !isWordStart(start - back) &&
      longer[start - back - 1]!.letter === longer[start - back - 1 + Math.abs(shift)]!.letter
    ) {
      back++;
    }
  }
  if (isWordStart(start - back)) {
    start -= back;
    end -= back;
  }

  const result = [...letters];
  for (const [index, old] of before.entries()) {
    const now = after[index]!;
    if (isMarkedAlike(old, now)) continue;
    const place = index < start ? index : index >= end ? index + shift : -1;
    const there = letters[place];
    if (!there || !isMarkedAlike(there, old)) return null;
    result[place] = { ...now, letter: there.letter };
  }
  // What was written within a link belongs to it, and would be the only thing that still leads there.
  const neighbor = start > 0 ? before[start - 1] : undefined;
  if (neighbor?.href !== undefined && after[start - 1]!.href !== neighbor.href) {
    for (
      let place = start;
      place < end + shift && letters[place]!.href === neighbor.href;
      place++
    ) {
      result[place] = { ...letters[place]!, href: after[start - 1]!.href };
    }
  }
  return { ...text, content: contentOf(result)! };
}

/**
 * Two versions of a block of which one has the same words as before and only marks some of them in another way, for example as a link: then one block can have everything.
 * Null when that is not so.
 */
export const mergeMarks = (base: DocBlock, mine: DocBlock, theirs: DocBlock): DocBlock | null =>
  bringMarks(base, mine, theirs) ?? bringMarks(base, theirs, mine);
