import {
  createBoard,
  updateAttempt,
  updateConcepts,
  updateQuestions,
  type DocBlock,
  type DrawingContent,
  type Id,
} from '@/domain';
import { runIn } from '../testing-computer';
import { pickAttempt, pickConcept, pickQuestion } from './records';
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
function edit(blocks: DocBlock[], { random, words }: World): DocBlock[] {
  const at = random.below(blocks.length);
  const block = blocks[at];
  const add = () =>
    blocks.toSpliced(random.below(blocks.length + 1), 0, paragraph(words.invent('text')));
  if (!block || random.chance(0.35)) return add();
  const others = blocks.toSpliced(at, 1);
  const kind = random.pick(['append', 'append', 'replace', 'delete', 'move', 'nest'] as const)!;
  if (kind === 'delete') return others;
  if (kind === 'move') return others.toSpliced(random.below(others.length + 1), 0, block);
  if (kind === 'nest') return nest(blocks, at);
  if (block.type !== 'paragraph') return add();
  const [before] = block.content as { text: string }[];
  const typed = words.invent('text');
  const text = kind === 'append' ? `${before!.text} ${typed}` : typed;
  return blocks.with(at, { ...block, content: [{ type: 'text', text, styles: {} }] });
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

interface TextOwner {
  collection: 'concepts' | 'questions' | 'attempts';
  id: Id;
}

const textOf = ({ app }: OpenTab, { collection, id }: TextOwner) => {
  const { attempts, concepts, questions } = app.useEntities.getState();
  if (collection === 'questions') return questions.get(id)?.answerDocumentId;
  return (collection === 'attempts' ? attempts : concepts).get(id)?.documentId;
};

const PICK = { concepts: pickConcept, questions: pickQuestion, attempts: pickAttempt };

function pickOwner(world: World, tab: OpenTab): TextOwner | null {
  const collection = world.random.pick([
    ...(['concepts', 'concepts', 'concepts', 'concepts'] as const),
    ...(['questions', 'questions', 'attempts'] as const),
  ])!;
  const record = PICK[collection](world, tab);
  return record ? { collection, id: record.id } : null;
}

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
  const documentId = app.createDocument(owner.id, blocks, basedOn);
  app.transact({ label: 'Write', undoable: false }, (tx) => {
    if (owner.collection === 'concepts') updateConcepts(tx, [owner.id], { documentId });
    else if (owner.collection === 'attempts') updateAttempt(tx, owner.id, { documentId });
    else updateQuestions(tx, [owner.id], { answerDocumentId: documentId });
  });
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
    world.act(tab, `writes in the text of ${owner.id}`, 'deletes', () => {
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
  world.act(tab, `adds a file to the text of ${owner.id}`, 'deletes', () => {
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

/** A board that is a drawing, which other steps draw in, delete and bring back. */
export function addDrawnBoard(world: World, tab: OpenTab): void {
  const content = drawingOf(world.words.invent('drawing'));
  const name = world.words.invent('board');
  world.act(tab, 'creates a board to draw on', 'replaces', () => {
    const drawingId = tab.app.createDrawing(content);
    world.drawings.add(drawingId);
    tab.app.transact({ label: 'Create board' }, (tx) =>
      createBoard(tx, { name, drawingIds: [drawingId] }),
    );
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
