import {
  correctResult,
  createConcept,
  createField,
  createFolder,
  createRelationship,
  createRelationshipType,
  createTableView,
  createTopic,
  deleteConcepts,
  deleteField,
  deleteFolder,
  deleteRelationships,
  deleteRelationshipType,
  deleteTableView,
  deleteTopic,
  moveFolder,
  moveTableView,
  moveTopic,
  RATINGS,
  recordResult,
  setValue,
  updateConcepts,
  updateField,
  updateRelationship,
  updateRelationshipType,
  type Rating,
  type Tx,
} from '@/domain';
import type { Random } from './random';
import { listsOf, type Effect, type OpenTab, type World } from './world';

/** Choosing among few records makes it likely that two tabs change the same one. */
const FEW = 5;

export const pickConcept = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).concepts.slice(0, FEW));
const pickTopic = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).topics.slice(0, 3));
const pickFolder = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).folders.slice(0, FEW));
const pickTableView = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).tableViews.slice(0, FEW));

export const pickRating = (random: Random): Rating => random.pick(RATINGS)!;

const change = (
  world: World,
  tab: OpenTab,
  label: string,
  effect: Effect,
  operation: (tx: Tx) => unknown,
): void =>
  world.act(tab, label, effect, () =>
    tab.app.transact({ label }, (tx: Tx): unknown => operation(tx)),
  );

export function addConcept(world: World, tab: OpenTab): void {
  const topic = pickTopic(world, tab);
  const title = world.words.invent('title');
  const topicIds = topic ? [topic.id] : [];
  change(world, tab, 'creates a concept', 'replaces', (tx) =>
    createConcept(tx, { title, topicIds }),
  );
}

export function addTopic(world: World, tab: OpenTab): void {
  const above = world.random.chance(0.5) ? pickTopic(world, tab) : undefined;
  const name = world.words.invent('topic');
  change(world, tab, 'creates a topic', 'replaces', (tx) =>
    createTopic(tx, { name, parentId: above?.id ?? null }),
  );
}

export function moveAnyTopic(world: World, tab: OpenTab): void {
  const [topic, above] = [pickTopic(world, tab), pickTopic(world, tab)];
  if (!topic) return;
  const parentId = above && above.id !== topic.id ? above.id : null;
  change(world, tab, `moves ${topic.id} into ${parentId}`, 'replaces', (tx) =>
    moveTopic(tx, topic.id, parentId),
  );
}

export function removeTopic(world: World, tab: OpenTab): void {
  const topic = pickTopic(world, tab);
  if (!topic) return;
  change(world, tab, `deletes ${topic.id}`, 'deletes', (tx) => deleteTopic(tx, topic.id));
}

export function addFolder(world: World, tab: OpenTab): void {
  const parent = world.random.chance(0.6) ? pickFolder(world, tab) : undefined;
  const name = world.words.invent('folder');
  change(world, tab, 'creates a folder', 'replaces', (tx) =>
    createFolder(tx, { name, parentId: parent?.id ?? null }),
  );
}

export function moveAnyFolder(world: World, tab: OpenTab): void {
  const [folder, parent] = [pickFolder(world, tab), pickFolder(world, tab)];
  if (!folder) return;
  const parentId = parent && parent.id !== folder.id ? parent.id : null;
  change(world, tab, `moves ${folder.id} into ${parentId}`, 'replaces', (tx) =>
    moveFolder(tx, folder.id, parentId),
  );
}

export function removeFolder(world: World, tab: OpenTab): void {
  const folder = pickFolder(world, tab);
  if (!folder) return;
  change(world, tab, `deletes ${folder.id}`, 'deletes', (tx) => deleteFolder(tx, folder.id));
}

export function addTableView(world: World, tab: OpenTab): void {
  const folder = pickFolder(world, tab);
  if (!folder) return;
  const name = world.words.invent('table view');
  change(world, tab, 'creates a table view', 'replaces', (tx) =>
    createTableView(tx, { folderId: folder.id, name }),
  );
}

export function moveAnyTableView(world: World, tab: OpenTab): void {
  const [view, folder] = [pickTableView(world, tab), pickFolder(world, tab)];
  if (!view || !folder) return;
  change(world, tab, `moves ${view.id} into ${folder.id}`, 'replaces', (tx) =>
    moveTableView(tx, view.id, folder.id),
  );
}

export function removeTableView(world: World, tab: OpenTab): void {
  const view = pickTableView(world, tab);
  if (!view) return;
  change(world, tab, `deletes ${view.id}`, 'deletes', (tx) => deleteTableView(tx, view.id));
}

export function editConcept(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  if (!concept) return;
  const { words, random } = world;
  const topicIds = listsOf(tab.app)
    .topics.slice(0, 2)
    .map(({ id }) => id);
  const patch = random.pick([
    { title: words.invent('title') },
    // The last one is the name of whoever was first.
    { otherNames: [...concept.otherNames, words.invent('other'), 'K8s'] },
    { missed: words.invent('missed') },
    { status: 'solid' as const },
    { topicIds },
  ])!;
  const label = `changes ${Object.keys(patch).join()} of ${concept.id}`;
  change(world, tab, label, 'replaces', (tx) => updateConcepts(tx, [concept.id], patch));
}

export function removeConcept(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  if (!concept) return;
  change(world, tab, `deletes ${concept.id}`, 'deletes', (tx) => deleteConcepts(tx, [concept.id]));
}

export function drawLine(world: World, tab: OpenTab): void {
  const source = pickConcept(world, tab);
  const others = listsOf(tab.app).concepts.filter(({ id }) => id !== source?.id);
  const target = world.random.pick(others.slice(0, FEW));
  if (!source || !target) return;
  const label = world.random.chance(0.4) ? world.words.invent('line') : '';
  const note = world.random.chance(0.2) ? world.words.invent('note') : '';
  const typeId = world.random.pick(ownKinds(tab))?.id;
  change(world, tab, `draws a line from ${source.id} to ${target.id}`, 'replaces', (tx) =>
    createRelationship(tx, {
      sourceId: source.id,
      targetId: target.id,
      label,
      note,
      ...(typeId && { typeId }),
    }),
  );
}

export function editLine(world: World, tab: OpenTab): void {
  const line = world.random.pick(listsOf(tab.app).relationships);
  if (!line) return;
  const label = world.words.invent('line');
  change(world, tab, `names the line ${line.id}`, 'replaces', (tx) =>
    updateRelationship(tx, line.id, { label }),
  );
}

export function removeLine(world: World, tab: OpenTab): void {
  const line = world.random.pick(listsOf(tab.app).relationships);
  if (!line) return;
  change(world, tab, `deletes the line ${line.id}`, 'deletes', (tx) =>
    deleteRelationships(tx, [line.id]),
  );
}

const ownKinds = ({ app }: OpenTab) =>
  listsOf(app).relationshipTypes.filter(({ name }) => name.startsWith('«'));

/** A kind of line of his own: a new one, or one that is renamed or deleted. */
export function changeKinds(world: World, tab: OpenTab): void {
  const { random, words } = world;
  const kind = random.pick(ownKinds(tab));
  if (!kind || random.chance(0.4)) {
    const name = words.invent('kind');
    change(world, tab, 'creates a kind of line', 'replaces', (tx) =>
      createRelationshipType(tx, { name }),
    );
  } else if (random.chance(0.5)) {
    const name = words.invent('kind');
    change(world, tab, `renames the kind ${kind.id}`, 'replaces', (tx) =>
      updateRelationshipType(tx, kind.id, { name, inverseName: name }),
    );
  } else {
    change(world, tab, `deletes the kind ${kind.id}`, 'deletes', (tx) =>
      deleteRelationshipType(tx, kind.id),
    );
  }
}

const ownFields = ({ app }: OpenTab) => listsOf(app).fields.filter(({ holds }) => holds === 'text');

/** A field of his own, which holds text: a new one, or one that is renamed or deleted. */
export function changeFields(world: World, tab: OpenTab): void {
  const { random, words } = world;
  const field = random.pick(ownFields(tab));
  if (!field || random.chance(0.4)) {
    const name = words.invent('field');
    change(world, tab, 'creates a field', 'replaces', (tx) =>
      createField(tx, { name, holds: 'text' }),
    );
  } else if (random.chance(0.5)) {
    const name = words.invent('field');
    change(world, tab, `renames the field ${field.id}`, 'replaces', (tx) =>
      updateField(tx, field.id, { name }),
    );
  } else {
    change(world, tab, `deletes the field ${field.id}`, 'deletes', (tx) =>
      deleteField(tx, field.id),
    );
  }
}

export function writeInField(world: World, tab: OpenTab): void {
  const [concept, field] = [pickConcept(world, tab), world.random.pick(ownFields(tab))];
  if (!concept || !field) return;
  const value = world.words.invent('value');
  change(world, tab, `writes in ${field.id} of ${concept.id}`, 'replaces', (tx) =>
    setValue(tx, [concept.id], field.id, value),
  );
}

export function practice(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  if (!concept) return;
  const rating = pickRating(world.random);
  change(world, tab, `practices ${concept.id}`, 'replaces', (tx) =>
    recordResult(tx, concept.id, rating),
  );
}

export function correctAnyResult(world: World, tab: OpenTab): void {
  const result = world.random.pick(listsOf(tab.app).practiceResults);
  if (!result) return;
  const rating = pickRating(world.random);
  change(world, tab, `corrects ${result.id}`, 'replaces', (tx) =>
    correctResult(tx, result.id, rating),
  );
}
