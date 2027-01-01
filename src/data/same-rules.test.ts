import { expect, it } from 'vitest';
import {
  buildAdjacency,
  conceptsForPractice,
  createChoice,
  createConcept,
  createField,
  createFolder,
  createRelationship,
  createTableView,
  createTopic,
  EMPTY_TABLE_FILTER,
  filterTable,
  PRIORITIES,
  RATINGS,
  RESULTS,
  STATUSES,
  TABLE_OPERATORS,
  tableFields,
  TYPE_FIELD_ID,
  type Concept,
  type DateFilter,
  type DocBlock,
  type Id,
  type TableContext,
  type TableFilter,
  type TableRule,
  type Tx,
} from '@/domain';
import { askAsProgram } from './testing-server';
import { openApp, resetBrowser } from './testing-tabs';

/**
 * Filters, the order of practice and “used in” exist twice: the app looks at what it has in memory, and the server asks its database, because programs and AIs ask it. Here both answer the same
 * hundreds of random questions. `FROM=… ROUNDS=…` asks others.
 */
const { FROM = '1', ROUNDS = '300' } = process.env;
let last = Number(FROM) * 7919 + 1;
/** The same numbers in every run, so that a failure can be repeated. */
const below = (limit: number): number => (last = (last * 48_271) % 2_147_483_647) % limit;
const pick = <T>(items: readonly T[]): T => items[below(items.length)]!;
const some = <T>(items: readonly T[], most = 3): T[] => [
  ...new Set(Array.from({ length: below(most + 1) }, () => pick(items))),
];
const WORDS = ['Bộ nhớ đệm', 'bo nho', 'Redis', 'redis_8', '100%', "it's", 'Đồng bộ', '🚀', 'a^b'];
const DAY = 86_400_000;
const now = Date.now();
/** Often at the edge of a day where the user is, and around the day on which a result is forgotten. */
const moment = (): string => {
  const at = new Date(now - pick([0, 1, 2, 3, 6, 7, 8, 89, 90, 91]) * DAY);
  if (below(2) === 0) {
    const [hours, minutes, seconds, rest] = pick([
      [0, 0, 0, 0],
      [23, 59, 59, 999],
    ] as const);
    at.setHours(hours, minutes, seconds, rest);
  }
  return new Date(Math.min(at.getTime(), now)).toISOString();
};
const day = (): string => moment().slice(0, 10);

/** Concepts with everything that a filter can ask for, also with values that do not fit: a deleted choice, a text in a field for numbers. */
function fill(tx: Tx): { folderId: Id; ids: readonly Id[]; topics: readonly Id[] } {
  const topics: Id[] = [];
  for (let count = 0; count < 9; count++) {
    const parentId = count > 2 ? pick(topics) : null;
    topics.push(createTopic(tx, { name: `Topic ${count}`, parentId }).id);
  }
  const fields = (['choices', 'text', 'number', 'date'] as const).map((holds) =>
    createField(tx, { name: holds, holds, isMultiple: true }),
  );
  const choices = ['A', 'B', 'C'].map(
    (name) => createChoice(tx, { fieldId: fields[0]!.id, name })!.id,
  );
  const types = tx
    .list('choices')
    .flatMap(({ fieldId, id }) => (fieldId === TYPE_FIELD_ID ? id : []));
  const valueFor = {
    choices: () => some([...choices, 'cho_gone']),
    text: () => pick(WORDS),
    number: () => pick([0, 1, 2.5, -3, 100]),
    date: day,
  };
  const ids = Array.from({ length: 70 }, (_, index) => {
    const values = Object.fromEntries(
      fields.flatMap(({ id, holds }) =>
        below(3) === 0 ? [] : [[id, valueFor[below(12) === 0 ? 'text' : holds]()]],
      ),
    );
    const { id } = createConcept(tx, {
      title: `${pick(WORDS)} ${index}`,
      otherNames: some(WORDS, 1).map((word) => `${word} khác ${index}`),
      typeId: pick([...types, null]),
      topicIds: some(topics),
      status: pick(STATUSES),
      priority: pick(PRIORITIES),
      missed: below(2) === 0 ? pick(WORDS) : '',
      values: values as Concept['values'],
    });
    const at = { createdAt: moment(), updatedAt: moment() };
    const results = Array.from({ length: below(3) }, (__, count) => ({
      id: `res_${index}-${count}`,
      conceptId: id,
      practicedAt: new Date(Date.parse(moment()) + count).toISOString(),
      rating: pick(RATINGS),
      previousRating: null,
      ...at,
    })).toSorted((a, b) => a.practicedAt.localeCompare(b.practicedAt));
    for (const result of results) tx.put('practiceResults', result);
    tx.update('concepts', id, {
      ...at,
      practiceCount: results.length,
      practicedAt: results.at(-1)?.practicedAt ?? null,
      lastResult: results.at(-1)?.rating ?? null,
    });
    return id;
  });
  for (let count = 0; count < 60; count++) {
    const typeId = pick(['rlt_uses', 'rlt_asks-about', 'rlt_related']);
    createRelationship(tx, { sourceId: pick(ids), targetId: pick(ids), typeId });
  }
  return { folderId: createFolder(tx, { name: 'All' })!.id, ids, topics };
}

/** Pages with links and drawings that lead to others, and a few with neither. */
function write(app: Awaited<ReturnType<typeof openApp>>, ids: readonly Id[]): void {
  const addressOf = (id: Id) => `/concepts/${id}`;
  for (const id of ids.slice(0, 40)) {
    const nodes = some(ids).map((to) => ({ id: `n_${to}`, text: to, link: addressOf(to) }));
    const drawingId = app.createDrawing({
      format: 'graph',
      formatVersion: 1,
      scene: { nodes, arrows: [], frames: [] },
      files: {},
      plainText: '',
    });
    const paragraph = (to: Id): DocBlock => ({
      id: `b_${to}`,
      type: 'paragraph',
      props: {},
      content: [
        { type: 'link', href: addressOf(to), content: [{ type: 'text', text: 'x', styles: {} }] },
      ],
      children: [],
    });
    const drawing = { id: 'd', type: 'drawing', props: { drawingId }, children: [] };
    // A page can also lead to itself, which is no place where it is used.
    const linked = [...some(ids), ...(below(4) === 0 ? [id] : [])];
    const blocks = [...linked.map(paragraph), ...(below(2) === 0 ? [drawing] : [])];
    const documentId = app.createDocument(id, blocks);
    app.transact({ label: 'Write' }, (tx) => tx.update('concepts', id, { documentId }));
  }
}

it('the app and the server answer every filter, the order of practice and “used in” in the same way', async () => {
  await resetBrowser();
  const app = await openApp();
  const { folderId, ids, topics } = app.transact({ label: 'Fill' }, fill);
  write(app, ids);
  expect(await app.persistence.flush()).toBe(true);
  // It asks the server where everything is used.
  await app.usesOf([ids[0]!]);

  const state = app.useEntities.getState();
  const uses = app.currentUses();
  const lines = buildAdjacency(state.relationships.values());
  const context: TableContext = {
    fields: state.fields,
    choices: state.choices,
    topics: state.topics,
    concepts: new Set(ids),
    countOf: uses.countOf,
    hasDrawing: uses.hasDrawing,
    connectedWith: (id) => lines.get(id)?.map(({ otherId }) => otherId) ?? [],
    now,
  };
  const askable = tableFields(state.fields.values(), true).filter(
    ({ operators }) => operators.length > 0,
  );
  const choices = [...state.choices.keys(), 'cho_gone'];
  const rule = (): TableRule => {
    const field = pick(askable);
    const operator = below(15) === 0 ? pick(TABLE_OPERATORS) : pick(field.operators);
    const values: Record<string, () => readonly (string | number)[]> = {
      topics: () => some([...topics, 'top_gone']),
      status: () => some(STATUSES),
      priority: () => some(PRIORITIES),
      result: () => some(RESULTS),
      connectedTo: () => some([...ids, 'cpt_gone']),
    };
    const byKind = {
      choices: () => some(choices),
      text: () => [pick(WORDS)],
      number: () => [pick([0, 1, 2, 2.5, 3])],
      date: () => [operator === 'within' ? pick([1, 2, 7, 90]) : day()],
    };
    const value = (values[field.name] ?? byKind[field.holds ?? 'text'])();
    return { field: field.name, operator, value, muted: below(10) === 0 };
  };
  const rules = () => Array.from({ length: below(4) }, rule);
  const dates = (): DateFilter =>
    below(3) === 0
      ? { type: 'last', days: pick([1, 2, 7, 90]) }
      : { type: 'between', from: pick([day(), null]), to: pick([day(), null]) };
  const filter = (): TableFilter => ({
    ...EMPTY_TABLE_FILTER,
    text: below(5) === 0 ? pick(WORDS) : '',
    ...(below(3) === 0 && { topicIds: some(topics), topicMatch: pick(['any', 'none'] as const) }),
    ...(below(4) === 0 && { typeIds: some(choices) }),
    ...(below(5) === 0 && { statuses: some(STATUSES), priorities: some(PRIORITIES) }),
    ...(below(5) === 0 && { results: some(RESULTS) }),
    ...(below(3) === 0 && { [pick(['updated', 'created', 'practiced'])]: dates() }),
    ...(below(3) === 0 && { rules: [rule()] }),
    advanced: {
      combinator: pick(['and', 'or'] as const),
      rules: Array.from({ length: below(4) }, () =>
        below(3) > 0
          ? rule()
          : {
              combinator: pick(['and', 'or'] as const),
              negated: below(2) === 0,
              rules: rules(),
            },
      ),
    },
  });

  // Stored like his own, and then asked for as an AI does it.
  const filters = Array.from({ length: Number(ROUNDS) }, filter);
  const views = app.transact({ label: 'Views' }, (tx) =>
    filters.map((one, index) => createTableView(tx, { folderId, name: `${index}`, filter: one })!),
  );
  expect(await app.persistence.flush()).toBe(true);
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const ask = async (viewId: Id, more: Record<string, string> = {}): Promise<Id[]> => {
    const query = new URLSearchParams({ tableViewId: viewId, limit: '200', timeZone, ...more });
    const { status, answer } = await askAsProgram('GET', `/concepts?${query}`);
    expect(status, JSON.stringify(answer)).toBe(200);
    return (answer as { items: { id: Id }[] }).items.map(({ id }) => id);
  };

  const sizes = new Set<number>();
  for (const view of views) {
    const where = JSON.stringify(view.filter);
    const shown = filterTable(state.concepts.values(), view.filter, context);
    sizes.add(shown.length);
    expect((await ask(view.id)).toSorted(), where).toEqual(shown.map(({ id }) => id).toSorted());
    const due = conceptsForPractice(shown, 'random', { now }).map(({ id }) => id);
    expect((await ask(view.id, { due: 'true' })).toSorted(), `due: ${where}`).toEqual(
      due.toSorted(),
    );
    // Of topics that are equally weak, either can come first, so only those without a topic are compared.
    const without = (found: readonly Id[]) =>
      found.flatMap((id) => {
        const { topicIds, lastResult, practicedAt, priority } = state.concepts.get(id)!;
        return topicIds.length > 0 ? [] : [[lastResult, practicedAt, priority]];
      });
    const weak = conceptsForPractice(shown, 'weak', { now }).map(({ id }) => id);
    expect(without(await ask(view.id, { sort: 'practice' })), `weak: ${where}`).toEqual(
      without(weak),
    );
  }
  // Otherwise it has only asked what nothing or everything fits to.
  expect(sizes.size).toBeGreaterThan(20);
}, 120_000);
