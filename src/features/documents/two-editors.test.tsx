import { closeHistory } from '@tiptap/pm/history';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { COLUMN, COLUMN_LIST, type DocBlock } from '@/domain';
import { toEditor, type DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';
import { openEditor, outline, paragraph, press, setCursor, shown } from './testing';

/**
 * Two editors of one document, in which random things happen. Every word is there once, so it is known
 * who has written and who has removed it, and undo must only ever concern the own steps.
 */
const ROUNDS = Number(process.env.ROUNDS ?? 100);
/** Rounds in which words were lost once. */
const FORMER_FAILURES = [20_246, 20_630];
const STEPS = 14;

/** The same numbers for the same seed, so that a round can be repeated. */
function createRandom(seed: number) {
  let state = seed;
  const next = () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
  return { next, pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]! };
}

const wordsOf = (editor: DocumentEditor): string[] =>
  outline(shown(editor))
    .join('\n')
    .match(/[a-z]\d+/g) ?? [];
const idsOf = (editor: DocumentEditor): string[] => {
  const ids: string[] = [];
  editor.forEachBlock(({ id }) => Boolean(ids.push(id)));
  return ids;
};

const START = [
  paragraph('a', 'a1 a2 a3'),
  paragraph('b', 'b1 b2 b3', [paragraph('n', 'n1 n2'), paragraph('m', 'm1 m2')]),
  paragraph('c', 'c1 c2 c3'),
  paragraph('d', 'd1 d2'),
];

const place = (type: string, id: string, children: DocBlock[]): DocBlock => ({
  id,
  type,
  props: type === COLUMN ? { width: 1 } : {},
  children,
});
const BESIDE = [
  START[0]!,
  place(COLUMN_LIST, 'list', [
    place(COLUMN, 'left', [START[1]!, START[2]!]),
    place(COLUMN, 'right', [START[3]!]),
  ]),
  paragraph('e', 'e1 e2'),
];

/** Puts the block with the cursor and the one behind it beside each other. */
function putBeside(editor: DocumentEditor): void {
  const { block, nextBlock, parentBlock } = editor.getTextCursorPosition();
  if (!nextBlock || nextBlock.type === COLUMN_LIST || parentBlock) return;
  const columns = [block, nextBlock].map((one) =>
    place(COLUMN, `column-${one.id}`, [one as unknown as DocBlock]),
  );
  editor.replaceBlocks(
    [block, nextBlock],
    toEditor([place(COLUMN_LIST, `list-${block.id}`, columns)]),
  );
}

/** Returns what went wrong, with the steps that led to it. */
function play(
  editors: readonly [DocumentEditor, DocumentEditor],
  seed: number,
  start: readonly DocBlock[],
): string | null {
  const { next, pick } = createRandom(seed);
  /** The words that each of them has written, or has removed at some time. */
  const own = [new Set<string>(), new Set<string>()] as const;
  const removedBy = new Map<string, number>();
  let typed = 0;

  const atWord = (run: (editor: DocumentEditor) => void) => (editor: DocumentEditor) => {
    const words = wordsOf(editor);
    if (words.length === 0) return;
    setCursor(editor, pick(words));
    run(editor);
  };
  const steps: Record<string, (editor: DocumentEditor) => void> = {
    type: atWord((editor) => editor.insertInlineContent(` w${++typed}`)),
    enter: atWord((editor) => press(editor, 'Enter')),
    join: (editor) => {
      const ids = idsOf(editor).filter((id) => editor.getBlock(id)?.content);
      editor.setTextCursorPosition(pick(ids), 'start');
      press(editor, 'Backspace');
    },
    up: atWord((editor) => editor.moveBlocksUp()),
    down: atWord((editor) => editor.moveBlocksDown()),
    nest: atWord((editor) => editor.nestBlock()),
    unnest: atWord((editor) => editor.unnestBlock()),
    remove: atWord((editor) => {
      const { from } = editor.prosemirrorState.selection;
      editor.transact((tr) => tr.delete(from - 2, from));
    }),
    format: atWord((editor) =>
      editor.updateBlock(editor.getTextCursorPosition().block, { type: 'quote' }),
    ),
    undo: (editor) => void editor.undo(),
    redo: (editor) => void editor.redo(),
    ...(start === BESIDE && { beside: atWord(putBeside) }),
  };
  // Some are more likely than others.
  const names = [...Object.keys(steps), ...'type type up down undo undo undo redo'.split(' ')];
  const log = [`Seed ${seed}`, ...outline(start)];

  for (let count = 0; count < STEPS; count++) {
    const index = next() < 0.5 ? 0 : 1;
    const [editor, other] = [editors[index], editors[1 - index]!];
    const name = pick(names);
    const before = wordsOf(editor);
    editor.transact((tr) => closeHistory(tr));
    steps[name]!(editor);
    editor.prosemirrorState.doc.check();

    const after = wordsOf(editor);
    log.push(`${index === 0 ? 'First' : 'Second'} editor, ${name}:`, ...outline(shown(editor)));
    const failed = (reason: string) => [...log, reason].join('\n');
    const ids = idsOf(editor);
    if (new Set(ids).size < ids.length) return failed('The same block is there twice.');
    const gone = before.filter((word) => !after.includes(word));
    const back = after.filter((word) => !before.includes(word));
    if (name === 'undo' || name === 'redo') {
      const lost = gone.filter((word) => !own[index].has(word));
      if (lost.length > 0) return failed(`Lost what was not written here: ${lost.join(' ')}`);
      const returned = back.filter((word) => removedBy.get(word) !== index);
      if (returned.length > 0) return failed(`Removed elsewhere, and back: ${returned.join(' ')}`);
    }
    for (const word of [...gone, ...back]) own[index].add(word);
    for (const word of gone) removedBy.set(word, index);
    showOutsideChange(other, shown(editor));
    if (outline(shown(other)).join('\n') !== outline(shown(editor)).join('\n')) {
      return failed('The other editor shows something else.');
    }
  }
  return null;
}

// What is written within half a second is one step, and the computer may be busy.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

it.each([
  ['in lines below each other', START, FORMER_FAILURES],
  ['in columns', BESIDE, []],
])(
  'undo in one of two editors never reverses what was done in the other one, %s',
  (_, start, formerFailures) => {
    const seeds = [...Array.from({ length: ROUNDS }, (__, index) => index + 1), ...formerFailures];
    const failures = seeds.map((seed) => {
      const editors = [openEditor(start), openEditor(start)] as const;
      const failure = play(editors, seed, start);
      for (const editor of editors) editor.unmount();
      return failure;
    });
    expect(failures.filter(Boolean).join('\n\n')).toBe('');
    // Many rounds take longer than usual on a busy computer.
  },
  60_000,
);
