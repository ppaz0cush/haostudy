import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  findBranch,
  fromOutline,
  toOutline,
  writeMindmap,
  type JsonValue,
  type Mindmap,
} from '@/domain';
import { createEditing } from './editing';
import type { Look } from './layout';

const look: Look = {
  measure: (text, size) => text.length * size * 0.55,
  wordsOf: ({ text }) => text,
  labels: new Map(),
};

const SCENE: JsonValue = {
  branches: [
    { id: 'root', text: 'Cache' },
    { id: 'a', parent: 'root', text: 'Redis', side: 'right' },
    { id: 'b', parent: 'root', text: 'Queue', side: 'left' },
  ],
  lines: [],
};

/** The history of the knowledge, with steps that somebody else takes. */
function fakeHistory() {
  let turn = 0;
  const general = { undo: 0, redo: 0, changedAt: 0 };
  return {
    general,
    change: () => Object.assign(general, { undo: ++turn, changedAt: turn, redo: 0 }),
    takeTurn: () => ++turn,
    turns: () => general,
    undo: vi.fn(() => Boolean(Object.assign(general, { undo: 0, redo: ++turn }))),
    redo: vi.fn(() => Boolean(Object.assign(general, { redo: 0, undo: ++turn }))),
  };
}

let saved: Mindmap[];
let writing: boolean[];
let history: ReturnType<typeof fakeHistory>;
let editing: ReturnType<typeof createEditing>;
const start = (scene: JsonValue = SCENE) => {
  saved = [];
  writing = [];
  history = fakeHistory();
  history.change();
  editing = createEditing(scene, history.takeTurn());
  editing.surroundWith({
    look: () => look,
    history,
    onChange: (map) => saved.push(map),
    onWriting: (isWriting) => writing.push(isWriting),
  });
};
beforeEach(() => start());

const state = () => editing.store.getState();
const words = (map: Mindmap | undefined = state().map) => map && toOutline(map.root);
const BEFORE = '- Cache\n  - Redis\n  - Queue';

describe('writing on a mindmap', () => {
  it('reports every letter, so that nothing is lost when the page is closed', () => {
    editing.add('a', 'child');
    expect(saved).toEqual([]);
    editing.change('S');
    editing.change('Sets 🚀');
    expect(saved.map(words)).toEqual([
      '- Cache\n  - Redis\n    - S\n  - Queue',
      '- Cache\n  - Redis\n    - Sets 🚀\n  - Queue',
    ]);
  });

  it('is one step for undo together with creating the branch', () => {
    editing.add('a', 'sibling');
    editing.change('Memcached');
    editing.finish();
    expect(words()).toBe('- Cache\n  - Redis\n  - Memcached\n  - Queue');
    editing.undo();
    expect(words()).toBe(BEFORE);
    editing.redo();
    expect(words()).toBe('- Cache\n  - Redis\n  - Memcached\n  - Queue');
  });

  it.each(['finish', 'cancel'] as const)(
    'leaves nothing behind when nothing is written, %s',
    (end) => {
      editing.add('a', 'child');
      editing.change('S');
      editing.change('  ');
      editing[end]();
      expect(words()).toBe(BEFORE);
      expect(words(saved.at(-1))).toBe(BEFORE);
      expect(state()).toMatchObject({ past: [], selectedId: 'a' });
      expect(writing).toEqual([true, false]);
    },
  );

  it('goes on with a child or a sibling', () => {
    editing.add('a', 'child');
    editing.change('Sets');
    editing.finish('child');
    editing.change('SADD');
    editing.finish('sibling');
    editing.change('SREM');
    editing.finish();
    expect(words()).toBe('- Cache\n  - Redis\n    - Sets\n      - SADD\n      - SREM\n  - Queue');
  });

  it('gives back what was there with Escape, and when everything was deleted', () => {
    for (const end of ['cancel', 'finish'] as const) {
      editing.write('a', '');
      if (end === 'cancel') editing.change('Other');
      editing[end]();
      expect(words()).toBe(BEFORE);
    }
    expect(words(saved.at(-1))).toBe(BEFORE);
    expect(state().past).toEqual([]);
  });

  it('changes nothing by looking, selecting, or opening a text', () => {
    editing.select('a');
    editing.write('a');
    editing.finish();
    editing.select(null);
    editing.reveal('b');
    editing.undo();
    expect(saved).toEqual([]);
  });

  it('has written what was open before something else happens', () => {
    editing.write('a');
    editing.change('Redis 8');
    editing.add('b', 'child');
    editing.change('Kafka');
    editing.select(null);
    expect(words()).toBe('- Cache\n  - Redis 8\n  - Queue\n    - Kafka');
  });
});

describe('a branch that leads to a concept', () => {
  const branch = (id: string) => findBranch(state().map.root, id);

  it('keeps words of its own, and is called like the concept when there are none', () => {
    editing.link('a', '/concepts/cpt_1', 'Redis Cluster');
    expect(branch('a')).toMatchObject({ text: 'Redis', link: '/concepts/cpt_1' });
    expect(branch('a')!.isNamed).toBeUndefined();
    editing.link('b', '/concepts/cpt_2', 'Queue');
    expect(branch('b')).toMatchObject({ text: 'Queue', isNamed: true });
    editing.write('b');
    editing.change('Waiting line');
    editing.finish();
    expect(branch('b')).toEqual(expect.not.objectContaining({ isNamed: true }));
    editing.write('b', '');
    editing.finish();
    expect(branch('b')!.isNamed).toBe(true);
  });
});

describe('what is easily forgotten', () => {
  const branch = (id: string) => findBranch(state().map.root, id);

  it('keeps words that are the former title of the concept', () => {
    // It was called "Redis" when the map was changed last, and shows "Redis Cluster" now.
    start({
      branches: [
        { id: 'root', text: 'Cache' },
        { id: 'a', parent: 'root', text: 'Redis', link: '/concepts/cpt_1', isNamed: true },
      ],
      lines: [],
    });
    const present = { ...look, wordsOf: () => 'Redis Cluster' };
    editing.surroundWith({
      look: () => present,
      history,
      onChange: (map) => saved.push(map),
      onWriting: () => {},
    });
    editing.write('a', '');
    editing.change('Redis');
    editing.finish();
    expect(branch('a')!.isNamed).toBeUndefined();
    expect(saved).not.toEqual([]);
  });

  it('is called like the next concept when it was called like the one before', () => {
    editing.link('a', '/concepts/cpt_1', 'Redis');
    editing.link('a', '/concepts/cpt_2', 'Kafka');
    expect(branch('a')).toMatchObject({ text: 'Kafka', isNamed: true });
  });

  it('can still redo after something new was given up', () => {
    editing.remove('b');
    editing.undo();
    editing.add('a', 'child');
    editing.cancel();
    editing.addLoose({ x: 0, y: 0 });
    editing.finish();
    editing.redo();
    expect(words()).toBe('- Cache\n  - Redis');
  });

  it('takes nothing older back after another computer has changed the map', () => {
    history.change();
    editing.remove('b');
    editing.write('a');
    editing.receive(SCENE);
    expect(writing).toEqual([true, false]);
    editing.undo();
    expect(history.undo).not.toHaveBeenCalled();
    history.change();
    editing.undo();
    expect(history.undo).toHaveBeenCalledOnce();
  });
});

describe('undo', () => {
  it('goes back step by step, also through what was done to the knowledge', () => {
    editing.remove('b');
    history.change();
    editing.undo();
    expect(history.undo).toHaveBeenCalledOnce();
    expect(words()).toBe('- Cache\n  - Redis');
    editing.undo();
    expect(words()).toBe(BEFORE);
    editing.redo();
    expect(words()).toBe('- Cache\n  - Redis');
    editing.redo();
    expect(history.redo).toHaveBeenCalledOnce();
  });

  it('never takes back what was done before the map was opened', () => {
    editing.undo();
    editing.undo();
    expect(history.undo).not.toHaveBeenCalled();
  });

  it('does not bring back what was there before another computer changed it', () => {
    editing.remove('b');
    saved = [];
    editing.receive({ branches: [{ id: 'root', text: 'From elsewhere' }], lines: [] });
    editing.undo();
    expect(words()).toBe('- From elsewhere');
    expect(saved).toEqual([]);
  });
});

it('makes every new branch like the one before it, wherever it comes', () => {
  const write = (text: string) => {
    editing.change(text);
    editing.finish();
    return state().selectedId!;
  };
  const lookOf = (id: string) => {
    const { tone, isBoxed } = findBranch(state().map.root, id)!;
    return isBoxed ? `${tone} box` : tone;
  };
  start({ branches: [{ id: 'root', text: 'Cache' }], lines: [] });
  editing.add('root', 'child');
  const first = write('Redis');
  expect(lookOf(first)).toBe('blue');
  editing.add(first, 'child');
  const below = write('Sets');
  expect(lookOf(below)).toBe('blue');

  editing.color(below, 'purple');
  expect([lookOf(first), lookOf(below)]).toEqual(['blue', 'purple box']);
  editing.add(below, 'sibling');
  expect(lookOf(write('Hashes'))).toBe('purple box');
  // On an empty place, also after one that was given up, and with nothing selected.
  editing.addLoose({ x: 500, y: 0 });
  editing.cancel();
  editing.select(null);
  editing.addLoose({ x: 500, y: 300 });
  const alone = write('Loose');
  expect(lookOf(alone)).toBe('purple');
  editing.color('root', 'amber');
  editing.select(null);
  editing.add('root', 'child');
  expect(lookOf(write('Main'))).toBe('purple');

  editing.select(first);
  editing.paste(fromOutline('- TTL\n  - LRU'), { x: 0, y: 0 });
  expect(findBranch(state().map.root, state().selectedId)).toMatchObject({
    tone: 'blue',
    children: [{ tone: 'blue' }],
  });
  editing.colorBelow(first);
  expect([lookOf(below), lookOf(alone)]).toEqual(['blue box', 'purple']);
  editing.undo();
  expect(lookOf(below)).toBe('purple box');
});

it('draws one line between two branches, and none that says the same', () => {
  const id = editing.addLine('a', 'b');
  expect(editing.addLine('b', 'a')).toBe(id);
  editing.setLineText(id, ' vì sao ');
  expect(state().map.lines).toEqual([{ id, from: 'a', to: 'b', text: 'vì sao' }]);
  editing.remove('a');
  expect(state().map.lines).toEqual([]);
});

it('stores nothing but what is on it', () => {
  start(null);
  expect(writeMindmap(state().map)).toBeNull();
  editing.addLoose({ x: 10, y: 20 });
  editing.change('Loose');
  editing.finish();
  expect(state().map.isFree).toBe(true);
  editing.sort();
  expect(state().map.isFree).toBeUndefined();
  expect(words()).toBe('- \n  - Loose');
});
