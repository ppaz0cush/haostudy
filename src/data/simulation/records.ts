import {
  addConceptToBoard,
  beginAttempt,
  correctReview,
  createBoard,
  createConcept,
  createFrame,
  createQuestion,
  createRelationship,
  createSubpage,
  createTopic,
  deleteAttempts,
  deleteBoard,
  drawingOf,
  deleteConcepts,
  deleteFrames,
  deleteQuestions,
  deleteRelationships,
  deleteSubpage,
  deleteTopic,
  moveSubpage,
  putOnSubpages,
  rateAttempt,
  recordReview,
  removeNodesFromBoard,
  SUBPAGE_SCOPES,
  updateBoardNodes,
  updateConcepts,
  updateFrames,
  updateQuestions,
  updateRelationship,
  type Confidence,
  type Tx,
} from '@/domain';
import type { Random } from './random';
import { listsOf, type Effect, type OpenTab, type World } from './world';

/** Choosing among few records makes it likely that two tabs change the same one. */
const FEW = 5;

export const pickConcept = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).concepts.slice(0, FEW));
export const pickQuestion = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).questions.slice(0, FEW));
/** Only those that are not finished, because the user can only write in these. */
export const pickAttempt = ({ random }: World, { app }: OpenTab) =>
  random.pick(
    listsOf(app)
      .attempts.filter(({ reviewId }) => !reviewId)
      .slice(0, 3),
  );
const pickBoard = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).boards.slice(0, 3));
const pickTopic = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).topics.slice(0, 3));

const pickSubpage = ({ random }: World, { app }: OpenTab) =>
  random.pick(listsOf(app).subpages.slice(0, FEW));

const placeOn = ({ below }: Random) => ({ x: below(500), y: below(500) });
export const pickConfidence = ({ below }: Random) => (1 + below(5)) as Confidence;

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

export function addQuestion(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  const draft = {
    title: world.words.invent('title'),
    note: world.random.chance(0.5) ? world.words.invent('note') : '',
    conceptIds: concept ? [concept.id] : [],
  };
  change(world, tab, 'creates a question', 'replaces', (tx) => createQuestion(tx, draft));
}

export function addTopic(world: World, tab: OpenTab): void {
  const name = world.words.invent('topic');
  change(world, tab, 'creates a topic', 'replaces', (tx) => createTopic(tx, { name }));
}

export function addSubpage(world: World, tab: OpenTab): void {
  const parent = pickSubpage(world, tab);
  const isInside = parent?.parentId === null && world.random.chance(0.6);
  const place = isInside
    ? { scope: parent.scope, parentId: parent.id }
    : { scope: world.random.pick(SUBPAGE_SCOPES)!, parentId: null };
  const name = world.words.invent('subpage');
  change(world, tab, 'creates a subpage', 'replaces', (tx) =>
    createSubpage(tx, { name, ...place }),
  );
}

export function moveAnySubpage(world: World, tab: OpenTab): void {
  const [subpage, parent] = [pickSubpage(world, tab), pickSubpage(world, tab)];
  if (!subpage) return;
  const parentId = parent && parent.id !== subpage.id ? parent.id : null;
  change(world, tab, `moves ${subpage.id} into ${parentId}`, 'replaces', (tx) =>
    moveSubpage(tx, subpage.id, parentId),
  );
}

export function putOnSubpage(world: World, tab: OpenTab): void {
  const subpage = pickSubpage(world, tab);
  if (!subpage) return;
  const { scope } = subpage;
  const pick = { concepts: pickConcept, questions: pickQuestion, boards: pickBoard }[scope];
  const record = pick(world, tab);
  if (!record) return;
  const isOn = record.subpageIds.includes(subpage.id);
  const patch = isOn ? { remove: [subpage.id] } : { add: [subpage.id] };
  const label = `${isOn ? 'takes' : 'puts'} ${record.id} ${isOn ? 'off' : 'on'} ${subpage.id}`;
  change(world, tab, label, 'replaces', (tx) => putOnSubpages(tx, scope, [record.id], patch));
}

export function removeSubpage(world: World, tab: OpenTab): void {
  const subpage = pickSubpage(world, tab);
  if (!subpage) return;
  change(world, tab, `deletes ${subpage.id}`, 'deletes', (tx) => deleteSubpage(tx, subpage.id));
}

export function addBoard(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  const name = world.words.invent('board');
  const places = new Map(concept ? [[concept.id, placeOn(world.random)]] : []);
  change(world, tab, 'creates a board', 'replaces', (tx) => createBoard(tx, { name }, places));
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
    { description: words.invent('description') },
    { status: 'solid' as const },
    { topicIds },
  ])!;
  const label = `changes ${Object.keys(patch).join()} of ${concept.id}`;
  change(world, tab, label, 'replaces', (tx) => updateConcepts(tx, [concept.id], patch));
}

export function editQuestion(world: World, tab: OpenTab): void {
  const question = pickQuestion(world, tab);
  if (!question) return;
  const { words, random } = world;
  const concept = pickConcept(world, tab);
  const patch = random.pick([
    { title: words.invent('title') },
    { note: words.invent('note') },
    { priority: 'high' as const },
    { conceptIds: concept ? [concept.id] : [] },
  ])!;
  const label = `changes ${Object.keys(patch).join()} of ${question.id}`;
  change(world, tab, label, 'replaces', (tx) => updateQuestions(tx, [question.id], patch));
}

export function removeConcept(world: World, tab: OpenTab): void {
  const concept = pickConcept(world, tab);
  if (!concept) return;
  change(world, tab, `deletes ${concept.id}`, 'deletes', (tx) => deleteConcepts(tx, [concept.id]));
}

export function removeQuestion(world: World, tab: OpenTab): void {
  const question = pickQuestion(world, tab);
  if (!question) return;
  change(world, tab, `deletes ${question.id}`, 'deletes', (tx) =>
    deleteQuestions(tx, [question.id]),
  );
}

export function removeTopic(world: World, tab: OpenTab): void {
  const topic = pickTopic(world, tab);
  if (!topic) return;
  change(world, tab, `deletes ${topic.id}`, 'deletes', (tx) => deleteTopic(tx, topic.id));
}

export function removeBoard(world: World, tab: OpenTab): void {
  const board = pickBoard(world, tab);
  if (!board) return;
  change(world, tab, `deletes ${board.id}`, 'deletes', (tx) => deleteBoard(tx, board.id));
}

export function connectConcepts(world: World, tab: OpenTab): void {
  const source = pickConcept(world, tab);
  const others = listsOf(tab.app).concepts.filter(({ id }) => id !== source?.id);
  const target = world.random.pick(others.slice(0, FEW));
  if (!source || !target) return;
  const label = world.random.chance(0.4) ? world.words.invent('connection') : '';
  change(world, tab, `connects ${source.id} with ${target.id}`, 'replaces', (tx) =>
    createRelationship(tx, { sourceId: source.id, targetId: target.id, label }),
  );
}

export function editConnection(world: World, tab: OpenTab): void {
  const connection = world.random.pick(listsOf(tab.app).relationships);
  if (!connection) return;
  const label = world.words.invent('connection');
  change(world, tab, `names the connection ${connection.id}`, 'replaces', (tx) =>
    updateRelationship(tx, connection.id, { label }),
  );
}

export function removeConnection(world: World, tab: OpenTab): void {
  const connection = world.random.pick(listsOf(tab.app).relationships);
  if (!connection) return;
  change(world, tab, `deletes the connection ${connection.id}`, 'deletes', (tx) =>
    deleteRelationships(tx, [connection.id]),
  );
}

export function placeConcept(world: World, tab: OpenTab): void {
  const board = pickBoard(world, tab);
  const concept = pickConcept(world, tab);
  if (!board || drawingOf(board) || !concept) return;
  const place = placeOn(world.random);
  change(world, tab, `puts ${concept.id} on ${board.id}`, 'replaces', (tx) =>
    addConceptToBoard(tx, board.id, concept.id, place),
  );
}

const pickNode = (world: World, tab: OpenTab) => world.random.pick(listsOf(tab.app).boardNodes);

export function moveNode(world: World, tab: OpenTab): void {
  const node = pickNode(world, tab);
  if (!node) return;
  const patch = { id: node.id, ...placeOn(world.random) };
  change(world, tab, `moves ${node.id}`, 'replaces', (tx) =>
    updateBoardNodes(tx, node.boardId, [patch]),
  );
}

export function removeNode(world: World, tab: OpenTab): void {
  const node = pickNode(world, tab);
  if (!node) return;
  change(world, tab, `takes ${node.id} from its board`, 'deletes', (tx) =>
    removeNodesFromBoard(tx, node.boardId, [node.id]),
  );
}

export function drawFrame(world: World, tab: OpenTab): void {
  const board = pickBoard(world, tab);
  if (!board) return;
  const title = world.words.invent('frame');
  const look = { title, color: 'blue' as const, width: 400, height: 300 };
  const place = placeOn(world.random);
  change(world, tab, `draws a frame on ${board.id}`, 'replaces', (tx) =>
    createFrame(tx, board.id, { ...look, ...place }),
  );
}

const pickFrame = (world: World, tab: OpenTab) =>
  world.random.pick(listsOf(tab.app).boardFrames.slice(0, FEW));

/** Moves it with everything in it, or makes it larger. */
export function changeFrame(world: World, tab: OpenTab): void {
  const frame = pickFrame(world, tab);
  if (!frame) return;
  const size = world.random.below(2) > 0 ? { width: frame.width + 100 } : {};
  const patch = { id: frame.id, ...placeOn(world.random), ...size };
  change(world, tab, `changes ${frame.id}`, 'replaces', (tx) =>
    updateFrames(tx, frame.boardId, [patch]),
  );
}

export function removeFrame(world: World, tab: OpenTab): void {
  const frame = pickFrame(world, tab);
  if (!frame) return;
  change(world, tab, `takes ${frame.id} away`, 'deletes', (tx) =>
    deleteFrames(tx, frame.boardId, [frame.id]),
  );
}

export function reviewQuestion(world: World, tab: OpenTab): void {
  const question = pickQuestion(world, tab);
  if (!question) return;
  const confidence = pickConfidence(world.random);
  change(world, tab, `practices ${question.id}`, 'replaces', (tx) =>
    recordReview(tx, question.id, confidence),
  );
}

export function correctAnyReview(world: World, tab: OpenTab): void {
  const review = world.random.pick(listsOf(tab.app).questionReviews);
  if (!review) return;
  const confidence = pickConfidence(world.random);
  change(world, tab, `corrects ${review.id}`, 'replaces', (tx) =>
    correctReview(tx, review.id, confidence, { atAnyTime: true }),
  );
}

/** Begins to answer a question as in the interview. */
export function attemptQuestion(world: World, tab: OpenTab): void {
  const question = pickQuestion(world, tab);
  if (!question) return;
  world.act(tab, `attempts ${question.id}`, 'replaces', () =>
    tab.app.transact({ label: 'Begin', undoable: false }, (tx) =>
      beginAttempt(tx, { questionId: question.id, plannedMinutes: 45 }),
    ),
  );
}

export function finishAttempt(world: World, tab: OpenTab): void {
  const attempt = pickAttempt(world, tab);
  if (!attempt) return;
  const confidence = pickConfidence(world.random);
  change(world, tab, `rates ${attempt.id}`, 'replaces', (tx) =>
    rateAttempt(tx, attempt.id, confidence),
  );
}

export function throwAwayAttempt(world: World, tab: OpenTab): void {
  const attempt = pickAttempt(world, tab);
  if (!attempt) return;
  change(world, tab, `throws ${attempt.id} away`, 'deletes', (tx) =>
    deleteAttempts(tx, [attempt.id]),
  );
}
