import {
  COLUMN,
  COLUMN_LIST,
  updateConcepts,
  withFittingColumns,
  type DocBlock,
  type DocText,
  type DrawingContent,
  type Id,
} from '@/domain';
import { runIn } from '../testing-computer';
import { pickConcept } from './records';
import { without, wordsIn } from './typed-words';
import type { OpenTab, World } from './world';

const paragraph = (text: string): DocBlock => ({
  id: `block-${text.slice(1, -1)}`,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children: [],
});

/** One change as a user makes it in the editor. */
const edit = (blocks: DocBlock[], world: World): DocBlock[] => [
  ...withFittingColumns(change(blocks, world)),
];

function change(blocks: DocBlock[], world: World): DocBlock[] {
  const { random, words } = world;
  const at = random.below(blocks.length);
  const block = blocks[at];
  const add = () =>
    blocks.toSpliced(random.below(blocks.length + 1), 0, paragraph(words.invent('text')));
  if (!block || random.chance(0.35)) return add();
  const others = blocks.toSpliced(at, 1);
  const kind = random.pick([
    'append',
    'append',
    'replace',
    'delete',
    'move',
    'nest',
    'beside',
    'note',
    'note',
  ] as const)!;
  if (kind === 'delete') return others;
  if (kind === 'move') return others.toSpliced(random.below(others.length + 1), 0, block);
  if (kind === 'nest') return nest(blocks, at);
  if (block.type === COLUMN_LIST) {
    const side = random.below(block.children.length);
    const column = block.children[side]!;
    const children = change(column.children, world);
    return blocks.with(at, {
      ...block,
      children: block.children.with(side, { ...column, children }),
    });
  }
  if (kind === 'beside') return putBeside(blocks, at);
  if (block.type !== 'paragraph') return add();
  const before = block.content as DocText[];
  if (kind === 'note') {
    const note = words.invent('note');
    if (random.chance(0.3)) return blocks.with(at, { ...block, props: { ...block.props, note } });
    const place = random.below(before.length);
    const noted = { ...before[place]!, styles: { note } };
    return blocks.with(at, { ...block, content: before.with(place, noted) });
  }
  const typed: DocText = { type: 'text', text: ` ${words.invent('text')}`, styles: {} };
  const content = kind === 'append' ? [...before, typed] : [typed];
  return blocks.with(at, { ...block, content });
}

/** Puts a block below the one before it, or takes everything out that is below it. */
function nest(blocks: DocBlock[], at: number): DocBlock[] {
  const block = blocks[at]!;
  if (block.children.length > 0) {
    return blocks.toSpliced(at, 1, { ...block, children: [] }, ...block.children);
  }
  const previous = blocks[at - 1];
  if (!previous) return blocks;
  const parent = { ...previous, children: [...previous.children, block] };
  return blocks.toSpliced(at - 1, 2, parent);
}

function putBeside(blocks: DocBlock[], at: number): DocBlock[] {
  const pair = blocks.slice(at, at + 2);
  if (pair.length < 2) return blocks;
  const place = (type: string, name: string, children: DocBlock[]): DocBlock => ({
    id: `${type}-${name}`,
    type,
    props: {},
    children,
  });
  const columns = pair.map((block) => place(COLUMN, block.id, [block]));
  return blocks.toSpliced(at, 2, place(COLUMN_LIST, pair[0]!.id, columns));
}

type TextOwner = Id;

const textOf = ({ app }: OpenTab, id: TextOwner) =>
  app.useEntities.getState().concepts.get(id)?.documentId;

const pickOwner = (world: World, tab: OpenTab): TextOwner | undefined =>
  pickConcept(world, tab)?.id;

/** The blocks of a text, or null when it cannot be loaded, so that nobody can write in it. */
async function openText(world: World, tab: OpenTab, owner: TextOwner): Promise<DocBlock[] | null> {
  const id = textOf(tab, owner);
  if (!id) return [];
  world.authors.set(id, world.authors.get(id) ?? new Set());
  await tab.app.loadDocument(id);
  return tab.app.getCachedDocument(id)?.blocks ?? null;
}

/** Like the editor. The first words in a text create it. */
function save(tab: OpenTab, owner: TextOwner, blocks: DocBlock[], basedOn: DocBlock[]): string {
  const { app } = tab;
  const existing = textOf(tab, owner);
  if (existing) {
    app.saveDocument(existing, blocks, basedOn);
    return existing;
  }
  const documentId = app.createDocument(owner, blocks, basedOn);
  app.transact({ label: 'Write', undoable: false }, (tx) =>
    updateConcepts(tx, [owner], { documentId }),
  );
  return documentId;
}

/** The app gets to know what was typed after a pause, or when the user goes somewhere else. */
export async function writeText(world: World, tab: OpenTab): Promise<void> {
  tab.handOver?.();
  const owner = pickOwner(world, tab);
  const before = owner && (await openText(world, tab, owner));
  if (!before || !tab.app.place.isOpen) return;
  const after = edit(before, world);
  const field = {};
  tab.handOver = () => {
    tab.handOver = null;
    tab.app.removeWaitingInput(field);
    // What others have added to the text since then is not part of `before`, so it has to stay.
    world.act(tab, `writes in the text of ${owner}`, 'deletes', () => {
      world.noteAuthor(save(tab, owner, after, before), tab.name);
    });
    const written = without(wordsIn(after), wordsIn(before));
    world.words.add(written, { writer: tab.name, at: world.clock.now() });
    world.words.release(without(wordsIn(before), wordsIn(after)));
  };
  tab.app.addWaitingInput(field, tab.handOver);
  const { handOver } = tab;
  const pause = world.random.chance(0.6) ? 0 : 350 + world.random.below(1650);
  void world
    .wait(pause)
    .then(() => tab.handOver === handOver && tab.app.place.isOpen && handOver());
}

export async function addFile(world: World, tab: OpenTab): Promise<void> {
  const owner = pickOwner(world, tab);
  const before = owner && (await openText(world, tab, owner));
  if (!before) return;
  const name = world.words.invent('file');
  world.act(tab, `adds a file to the text of ${owner}`, 'deletes', () => {
    const url = tab.app.addAttachment(new File([name], name, { type: 'image/png' }));
    const image = { ...paragraph(name), type: 'image', props: { url, name }, content: undefined };
    world.noteAuthor(save(tab, owner, [...before, image], before), tab.name);
  });
}

const drawingOf = (texts: string): DrawingContent => ({
  format: 'x',
  formatVersion: 1,
  scene: { texts },
  files: {},
  plainText: texts,
});

export function addDrawing(world: World, tab: OpenTab): void {
  const content = drawingOf(world.words.invent('drawing'));
  world.act(tab, 'creates a drawing', 'replaces', () => {
    world.drawings.add(tab.app.createDrawing(content));
  });
}

/** A drawing is only open in one tab of a computer at a time, but others may be offline and draw in it as well. */
export async function draw(world: World, tab: OpenTab): Promise<void> {
  const { app } = tab;
  const id = world.random.pick([...world.drawings]);
  const release = id && (await app.reserveDrawing(id));
  if (!release) return;
  const before = app.getCachedDrawing(id)?.content;
  await world.wait(world.random.below(3000));
  if (!app.place.isOpen) return;
  if (before) {
    const kept = world.random.chance(0.7) ? before.plainText : '';
    const after = drawingOf(`${kept} ${world.words.invent('drawing')}`);
    world.act(tab, `draws in ${id}`, 'deletes', () =>
      app.saveDrawing(id, after, { basedOn: before, newFiles: [] }),
    );
    world.words.release(without(wordsIn(before), wordsIn(after)));
  }
  runIn(app.place, release);
}
