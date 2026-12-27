import { expect, it } from 'vitest';
import { mergeBlocks } from '../document/merge-blocks';
import type { DocBlock } from '../entities/document';
import { takeBackText } from './text';
import { allOf, byId } from './text-blocks';

/** So many stories are told. More of them: SEEDS=100000 npx vitest run src/domain/undoing/text-random.test.ts */
const SEEDS = Number(process.env.SEEDS ?? 1500);

/** The same numbers in every run, so that a failure can be repeated. */
function startRolling(seed: number) {
  let state = seed * 7919 + 1;
  const below = (limit: number) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
  return { below, oneOf: <T>(list: readonly T[]): T => list[below(list.length)]! };
}
type Dice = ReturnType<typeof startRolling>;

const wordsOf = (block: DocBlock): string[] =>
  (block.content as { text: string }[]).flatMap(({ text }) => text.split(' ').filter(Boolean));
const allWords = (blocks: readonly DocBlock[]) => allOf(blocks).flatMap(wordsOf);
const withWords = (block: DocBlock, words: readonly string[]): DocBlock => ({
  ...block,
  content: words.length > 0 ? [{ type: 'text', text: words.join(' '), styles: {} }] : [],
});
const paragraph = (id: string, words: readonly string[], children: DocBlock[] = []): DocBlock =>
  withWords({ id, type: 'paragraph', props: {}, children }, words);
/** Puts something else in the place of a block, wherever it is. */
const replace = (
  blocks: readonly DocBlock[],
  id: string,
  by: (block: DocBlock) => DocBlock[],
): DocBlock[] =>
  blocks.flatMap((block) =>
    block.id === id ? by(block) : [{ ...block, children: replace(block.children, id, by) }],
  );
const show = (blocks: readonly DocBlock[]): string =>
  blocks
    .map((block) => {
      const color = block.props.textColor === 'default' ? '' : (block.props.textColor ?? '');
      const looks = [block.type === 'paragraph' ? '' : '•', color].join('');
      const inside = block.children.length > 0 ? `[${show(block.children)}]` : '';
      return `${block.id}${looks}:"${wordsOf(block).join(' ')}"${inside}`;
    })
    .join('  ');

/**
 * Everything that people and AIs do to a text. A word says who has written it, and exists once. `size` words belong together
 * and are never separated.
 */
function startWriting({ below, oneOf }: Dice, size: number) {
  let count = 0;
  const id = () => `b${(count += 1)}`;
  const sayAs = (who: string) => {
    count += 1;
    return Array.from({ length: size }, (_, index) => `${who}${count}${'abcde'[index]}`);
  };
  const cut = (words: readonly string[]) => size * below(words.length / size + 1);
  const some = (words: readonly string[], percent: number) =>
    words.filter((_, index) => (index % size === 0 ? (isKept = below(100) < percent) : isKept));
  let isKept = true;

  function change(blocks: DocBlock[], who: string, earlier: readonly DocBlock[]): DocBlock[] {
    const all = allOf(blocks);
    if (all.length === 0) return [paragraph(id(), sayAs(who))];
    const block = oneOf(all);
    const words = wordsOf(block);
    const without = replace(blocks, block.id, () => []);
    const isInside = new Set(allOf([block]).map((one) => one.id));
    const others = all.filter((one) => !isInside.has(one.id));
    const put = (...by: DocBlock[]) => replace(blocks, block.id, () => by);
    switch (below(15)) {
      case 0: {
        const place = cut(words);
        return put(withWords(block, words.toSpliced(place, 0, ...sayAs(who))));
      }
      case 1:
        return put(block, paragraph(id(), sayAs(who)));
      case 2:
        return put(block, paragraph(id(), [], below(2) ? [paragraph(id(), sayAs(who))] : []));
      case 3:
        return put(withWords(block, [...some(words, 50), ...sayAs(who)]));
      case 4:
        return put(withWords(block, some(words, 50)));
      case 5:
        return without;
      case 6:
        return without.toSpliced(below(without.length + 1), 0, block);
      case 7: {
        if (others.length === 0) return blocks;
        const place = below(2);
        return replace(without, oneOf(others).id, (one) => [
          { ...one, children: place ? [...one.children, block] : [block, ...one.children] },
        ]);
      }
      // Divided, with what is inside of it in one of both.
      case 8:
      case 9: {
        const place = cut(words);
        const [first, second] = below(2) ? [block.children, []] : [[], block.children];
        return put(
          { ...withWords(block, words.slice(0, place)), children: first },
          paragraph(id(), words.slice(place), second),
        );
      }
      case 10: {
        if (others.length === 0) return blocks;
        return replace(without, oneOf(others).id, (one) => [
          {
            ...withWords(one, [...wordsOf(one), ...words]),
            children: [...one.children, ...block.children],
          },
        ]);
      }
      case 11:
        return put({ ...block, props: { textColor: oneOf(['red', 'blue', 'default']) } });
      case 12:
        return put({ ...block, type: oneOf(['paragraph', 'bulletListItem']) });
      // Said again somewhere else, also from an earlier version.
      case 13: {
        const source = below(3) ? block : oneOf([...earlier, block]);
        return put(block, paragraph(id(), wordsOf(source)));
      }
      default: {
        if (below(4) > 0) return blocks;
        const kept = some(allWords(blocks), 60);
        const parts = Array.from({ length: Math.ceil(kept.length / size / 2) }, (_, index) =>
          kept.slice(index * size * 2, (index + 1) * size * 2),
        );
        return parts.map((part) => paragraph(id(), below(2) ? [...part, ...sayAs(who)] : part));
      }
    }
  }
  return { change };
}

interface Note {
  who: string;
  before: DocBlock[];
  after: DocBlock[];
  /** What has stayed; null as long as nobody has tried. */
  only: ReadonlySet<string> | null;
  isDone: boolean;
}

/** As the server does it with the notes of a job. */
function takeBack(notes: readonly Note[], who: string, pressed: DocBlock[]) {
  let text = pressed;
  const stayed: string[] = [];
  const own = notes.filter((note) => note.who === who);
  if (own.every(({ isDone }) => isDone)) return { text, stayed };
  for (const note of own.toReversed()) {
    const only = note.isDone ? new Set<string>() : note.only;
    const result = takeBackText(note.before, note.after, text, { pressed, only });
    text = result.blocks;
    const names = [...result.stayed, ...result.deleted.map(({ id }) => id)];
    note.only = new Set(names);
    note.isDone = names.length === 0;
    stayed.push(...names);
    for (const id of result.stayed) {
      expect(allOf(result.blocks).map((block) => block.id)).toContain(id);
    }
  }
  return { text, stayed };
}

const HIM = 'he';

/** Words that were not there when the job met them first: it has said them, or said them again. */
function broughtBy(notes: readonly Note[]): Set<string> {
  const [met, brought] = [new Set<string>(), new Set<string>()];
  for (const { before, after } of notes) {
    for (const word of allWords(before)) met.add(word);
    for (const word of allWords(after)) if (!met.has(word)) brought.add(word);
    for (const word of brought) met.add(word);
  }
  return brought;
}

/** Single words that the job has used once more, as everybody uses "is" and "of". Only whole passages are kept for that. */
function repeatedBy(notes: readonly Note[]): string[] {
  const times = (blocks: readonly DocBlock[], word: string) =>
    allWords(blocks).filter((one) => one === word).length;
  return notes.flatMap(({ before, after }) =>
    allWords(after).filter((word) => times(after, word) > times(before, word)),
  );
}

function tell(seed: number, size: number): void {
  const dice = startRolling(seed);
  const { below, oneOf } = dice;
  const { change } = startWriting(dice, size);
  const story: string[] = [`seed ${seed}, ${size} words at once`];
  let text: DocBlock[] = [];
  for (let step = 0; step < 3 + below(5); step += 1) text = change(text, HIM, []);
  story.push(`${HIM}: ${show(text)}`);
  const notes: Note[] = [];
  const versions = [text];

  const write = (who: string, times: number) => {
    // A tab, or an AI, that has not seen the last changes.
    const base = below(4) === 0 ? oneOf(versions) : text;
    let next = base;
    for (let time = 0; time < times; time += 1) next = change(next, who, versions.flatMap(allOf));
    if (base !== text) next = mergeBlocks(base, next, text);
    const last = notes.at(-1);
    if (last?.who === who && last.after === text && !last.only) last.after = next;
    else if (who !== HIM) notes.push({ who, before: text, after: next, only: null, isDone: false });
    text = next;
    versions.push(text);
    story.push(`${who}: ${show(text)}`);
  };
  const check = (
    who: string,
    pressed: DocBlock[],
    what: string,
    stayed: readonly string[],
    mayGo: ReadonlySet<string> = new Set(),
  ) => {
    story.push(`${what} ${who}: ${show(text)}`, `stayed: ${stayed.join(' ')}`);
    const where = story.join('\n');
    const has = new Set(allWords(text));
    // This is the promise: nobody loses a word that he has written.
    const lost = allWords(pressed).filter(
      (word) => !word.startsWith(who) && !has.has(word) && !mayGo.has(word),
    );
    expect(lost, where).toEqual([]);
    const ids = allOf(text).map(({ id }) => id);
    expect(new Set(ids).size, where).toBe(ids.length);
  };

  write('A', 1 + below(3));
  for (let step = 0; step < below(6); step += 1) write(oneOf([HIM, HIM, 'A', 'B']), 1 + below(2));
  for (const who of ['A', 'B']) {
    const own = notes.filter((note) => note.who === who);
    if (own.length === 0) continue;
    const brought = broughtBy(own);
    if (size === 1) for (const word of repeatedBy(own)) brought.add(word);
    const pressed = text;
    const first = takeBack(own, who, pressed);
    ({ text } = first);
    versions.push(text);
    check(who, pressed, 'undo', first.stayed, brought);
    if (own.length === 1 && own[0]!.after === pressed) {
      expect(show(text), story.join('\n')).toBe(show(own[0]!.before));
    }
    if (size > 1 && first.stayed.length === 0) {
      // Then it is as if the job had never been.
      const has = allWords(text);
      const where = story.join('\n');
      const said = new Set(
        own.flatMap(({ before, after }) => {
          const had = new Set(allWords(before));
          return allWords(after).filter((word) => !had.has(word));
        }),
      );
      expect(
        has.filter((word) => word.startsWith(who) && said.has(word)),
        where,
      ).toEqual([]);
      const placed = new Set<string>();
      const removed = own.flatMap(({ before, after }) => {
        const [had, kept] = [byId(allOf(before)), byId(allOf(after))];
        for (const { id } of kept.values()) {
          const words = had.has(id) ? wordsOf(had.get(id)!) : [];
          for (const word of wordsOf(kept.get(id)!)) {
            if (!words.includes(word)) placed.add(`${id} ${word}`);
          }
        }
        const left = new Set(allWords(after));
        // Somebody whose text was old has written in a block that the job had changed: that is how it has to be, and the
        // other version, "<id>-2", is only that of the job.
        const later = versions.slice(versions.indexOf(after) + 1).flatMap(allOf);
        const isHis = (id: string) =>
          id.includes('-') || later.some((one) => one.id.startsWith(`${id}-`));
        // They were there again, and it was not the job that has deleted them then.
        const wasBack = new Set(later.flatMap(wordsOf));
        return [...had.values()]
          .filter(({ id }) => !isHis(id))
          .flatMap((block) => wordsOf(block).filter((word) => !placed.has(`${block.id} ${word}`)))
          .filter((word) => !left.has(word) && !wasBack.has(word));
      });
      expect(
        removed.filter((word) => !word.startsWith(who) && !has.includes(word)),
        where,
      ).toEqual([]);
    }

    // Asking again takes back no more than what was kept twice, and then nothing.
    const again = takeBack(own, who, text);
    text = again.text;
    check(who, pressed, 'undo again', again.stayed, brought);
    expect(show(takeBack(own, who, text).text), story.join('\n')).toBe(show(text));

    if (below(2)) {
      const undone = text;
      const now = below(2) ? text : change(text, HIM, []);
      const back = takeBackText(pressed, undone, now);
      story.push(`before bringing back: ${show(now)}`);
      text = back.blocks;
      // The job has removed these, and does so again.
      const removed = new Set(allWords(undone));
      for (const word of allWords(pressed)) removed.delete(word);
      if (size === 1) {
        const taking = { who, before: pressed, after: undone, only: null, isDone: false };
        for (const word of repeatedBy([taking])) removed.add(word);
      }
      check('?', now, 'bring back', back.stayed, removed);
      text = undone;
      story.splice(-3);
    }
    for (let round = 0; round < below(3); round += 1) {
      write(oneOf([HIM, HIM, 'C']), 1 + below(2));
      const before = text;
      const rest = takeBack(own, who, before);
      ({ text } = rest);
      versions.push(text);
      check(who, before, 'undo the rest', rest.stayed, brought);
    }
  }
}

it('never loses a word that somebody else has written, and says when it is not all undone', () => {
  const start = Number(process.env.FROM ?? 0);
  for (let seed = start; seed < start + SEEDS; seed += 1)
    for (const size of [1, 5]) tell(seed, size);
});
