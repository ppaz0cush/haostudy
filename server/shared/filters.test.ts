import { beforeAll, describe, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import {
  EMPTY_BOARD_FILTER,
  EMPTY_CONCEPT_FILTER,
  filterBoards,
  type Board,
  type BoardField,
  type BoardFilter,
  EMPTY_QUESTION_FILTER,
  type ConceptField,
  type Conditions,
  type QuestionField,
  type Rule,
  filterConcepts,
  filterQuestions,
  PRIORITIES,
  questionsForPractice,
  readinessOf,
  STATUSES,
  type Concept,
  type ConceptFilter,
  type Question,
  type QuestionFilter,
} from '@/domain';
import type { Overview } from '../overview/schema';
import { startProgram, type Program } from '../testing/program';
import { board, concept, connection, place, question, text, topic } from '../testing/records';

/**
 * The app filters with functions of the domain, and the server with SQL, because it cannot load everything for each
 * request. Both have to find the same, so whoever changes a rule in one of them is reminded of the other.
 */
const DAY = 86_400_000;
const TOPICS = ['top_0', 'top_1', 'top_2'];
const pick = <T>(values: readonly T[], index: number): T => values[index % values.length]!;

/** Around noon, and not on a day at which one of the filters begins, so that this does not depend on when the test runs either. */
const daysAgo = (days: number) =>
  new Date((Math.floor(Date.now() / DAY) - days + 0.5) * DAY).toISOString();

const dated = (index: number) => ({
  updatedAt: daysAgo(pick([0, 3, 40], index)),
  createdAt: pick(
    [
      '2026-01-02T23:59:59.999Z',
      '2026-01-03T00:00:00.000Z',
      '2026-01-04T23:59:59.999Z',
      '2026-01-05T00:00:00.000Z',
    ],
    Math.floor(index / 2),
  ),
});
/** Each of them leaves some of the records out. */
const DATES: [string, Partial<Pick<ConceptFilter, 'updated' | 'created'>>][] = [
  ['updated=7', { updated: { type: 'last', days: 7 } }],
  [
    'created=2026-01-03..2026-01-04',
    { created: { type: 'between', from: '2026-01-03', to: '2026-01-04' } },
  ],
  ['created=2026-01-05..', { created: { type: 'between', from: '2026-01-05', to: null } }],
  [
    'created=..2026-01-02&updated=30',
    {
      created: { type: 'between', from: null, to: '2026-01-02' },
      updated: { type: 'last', days: 30 },
    },
  ],
];

const mixed = (index: number) => ({
  ...dated(index),
  topicIds: pick([[], ['top_0'], ['top_1', 'top_0'], ['top_2']], index),
  status: pick(STATUSES, Math.floor(index / 4)),
  priority: pick(PRIORITIES, index),
  archivedAt: index % 7 === 6 ? '2026-01-02T03:04:05.678Z' : null,
});

const concepts = Array.from({ length: 60 }, (_, index) =>
  concept(`cpt_${index}`, { ...mixed(index), documentId: index % 5 ? null : `doc_c${index}` }),
);
const CONNECTED = [2, 9, 23, 31].map((index) => [`cpt_${index}`, `cpt_${index + 1}`] as const);
const questions = Array.from({ length: 120 }, (_, index) =>
  question(`qst_${index}`, {
    ...mixed(index),
    note: index % 3 ? '' : 'Đồng bộ',
    conceptIds: pick([[], ['cpt_1'], ['cpt_2', 'cpt_1'], ['cpt_3'], []], index),
    confidence: pick([null, 1, 2, 3, 4, 5, 4] as const, index),
    // Half a day away from every limit, so that the time at which the test runs does not matter.
    lastReviewedAt:
      index % 7 ? new Date(Date.now() - (pick([1, 8, 40], index) - 0.5) * DAY).toISOString() : null,
    answerDocumentId: index % 5 ? null : `doc_q${index}`,
  }),
);
const texts = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].flatMap((index) => [
  text(`doc_c${index}`, 'Words'),
  text(`doc_q${index}`, 'Words'),
  text(`doc_q${index + 60}`, 'Words'),
]);
const valuesOf = <T>(changes: readonly RecordChange[]) => changes.map(({ value }) => value as T);
const allConcepts = valuesOf<Concept>(concepts);
const allQuestions = valuesOf<Question>(questions);

const withFields = (change: RecordChange, fields: Partial<Board>) =>
  ({ ...change, value: { ...change.value, ...fields } }) as RecordChange;
const CONTENTS: Record<string, string[]> = {
  brd_0: [],
  brd_1: ['cpt_1', 'cpt_2'],
  brd_2: ['cpt_2'],
  brd_3: ['cpt_3'],
};
const boards = Object.keys(CONTENTS).map((id, index) =>
  withFields(board(id), {
    ...dated(index * 2),
    topicIds: pick([[], ['top_0'], ['top_1', 'top_0'], ['top_2']], index),
    description: index % 2 ? 'Đồng bộ' : '',
    priority: pick(PRIORITIES, index),
  }),
);

let program: Program;
beforeAll(async () => {
  program = await startProgram();
  await program.store([
    ...TOPICS.map((id) => topic(id)),
    ...texts,
    ...concepts,
    ...CONNECTED.map(([source, target]) =>
      connection(`rel_${source}`, source, target, 'rlt_related'),
    ),
    ...questions,
    ...boards,
    ...Object.entries(CONTENTS).flatMap(([id, conceptIds]) =>
      conceptIds.map((conceptId) => place(`nod_${id}_${conceptId}`, id, conceptId)),
    ),
  ]);
});

const list = async <T>(path: string) =>
  (await program.ask<{ items: T[] }>('GET', `${path}&limit=200`)).items;
const idsOf = (records: readonly { id: string }[]) => records.map(({ id }) => id).toSorted();

it.each<[string, Partial<ConceptFilter>]>([
  ['archived=no', {}],
  ['archived=yes', { archived: true }],
  ['topicIds=top_0,top_2', { topicIds: ['top_0', 'top_2'] }],
  ['status=new,solid', { statuses: ['new', 'solid'] }],
  ['priority=high', { priorities: ['high'] }],
  ['document=with', { document: 'with' }],
  ['document=without', { document: 'without' }],
  ['isolated=true', { connections: 'isolated' }],
  ['topicIds=top_0&topicMatch=none', { topicIds: ['top_0'], topicMatch: 'none' }],
  ['topicMatch=none', { topicMatch: 'none' }],
  ['topicMatch=empty', { topicMatch: 'empty' }],
  ['topicMatch=filled', { topicMatch: 'filled' }],
  ['topicIds=top_2&isolated=true', { topicIds: ['top_2'], connections: 'isolated' }],
  ...DATES,
])('concepts with %s are those that the app shows', async (query, filter) => {
  const connected = new Set<string>(CONNECTED.flat());
  const expected = filterConcepts(allConcepts, { ...EMPTY_CONCEPT_FILTER, ...filter }, (id) =>
    connected.has(id),
  );
  expect(expected).not.toEqual([]);
  expect(idsOf(await list<Concept>(`/concepts?${query}`))).toEqual(idsOf(expected));
});

it.each<[string, Partial<QuestionFilter>]>([
  ['archived=no', {}],
  ['archived=yes', { archived: true }],
  ['topicIds=top_0,top_2', { topicIds: ['top_0', 'top_2'] }],
  ['conceptIds=cpt_1,cpt_3', { conceptIds: ['cpt_1', 'cpt_3'] }],
  [
    'topicIds=top_0&conceptIds=cpt_1&conceptMatch=none',
    { topicIds: ['top_0'], conceptIds: ['cpt_1'], conceptMatch: 'none' },
  ],
  ['topicMatch=empty&conceptMatch=filled', { topicMatch: 'empty', conceptMatch: 'filled' }],
  ['topicMatch=filled&conceptMatch=empty', { topicMatch: 'filled', conceptMatch: 'empty' }],
  ['status=editing', { statuses: ['editing'] }],
  ['priority=medium,low', { priorities: ['medium', 'low'] }],
  ['confidence=0,4', { confidences: [0, 4] }],
  ['notReviewedForDays=7', { notReviewedForDays: 7 }],
  ['answer=with', { answer: 'with' }],
  ['answer=without', { answer: 'without' }],
  ['topicIds=top_0&confidence=0,1', { topicIds: ['top_0'], confidences: [0, 1] }],
  ...DATES,
])('questions with %s are those that the app shows', async (query, filter) => {
  const expected = filterQuestions(allQuestions, { ...EMPTY_QUESTION_FILTER, ...filter });
  expect(expected).not.toEqual([]);
  expect(idsOf(await list<Question>(`/questions?${query}`))).toEqual(idsOf(expected));
});

const rule = <F extends string>(
  field: F,
  operator: Rule['operator'],
  value: Rule['value'] = [],
  muted = false,
): Rule<F> => ({ field, operator, value, muted });
const all = <F extends string>(...rules: Conditions<F>['rules']): Conditions<F> => ({
  combinator: 'and',
  rules,
});
const some = <F extends string>(...rules: Rule<F>[]) => ({ combinator: 'or' as const, rules });
const asParameter = (advanced: Conditions) =>
  `advanced=${encodeURIComponent(JSON.stringify(advanced))}`;

describe('the advanced filter', () => {
  it.each<[string, Conditions<QuestionField>]>([
    [
      'one topic without another',
      all(rule('topics', 'any', ['top_0']), rule('topics', 'none', ['top_1'])),
    ],
    [
      'a topic with one of two properties',
      all(
        rule('topics', 'any', ['top_0', 'top_2']),
        some(rule('priority', 'any', ['high']), rule('confidence', 'any', [0, 1, 2])),
      ),
    ],
    [
      'two groups of which one has to match',
      some<QuestionField>(rule('concepts', 'empty'), rule('status', 'none', ['new', 'editing'])),
    ],
    ['no topic, or no answer', some(rule('topics', 'empty'), rule('answer', 'empty'))],
    ['reviewed lately', all(rule('reviewed', 'any', [7]))],
    ['not reviewed lately, or never', all(rule('reviewed', 'none', [7]))],
    ['never reviewed', all(rule('reviewed', 'empty'))],
    ['reviewed and answered', all(rule('reviewed', 'filled'), rule('answer', 'filled'))],
    ['not rated', all(rule('confidence', 'any', [0]))],
    ['rated', all(rule('confidence', 'none', [0]))],
    ['words in the title and the note', all(rule('words', 'any', ['Đồng 11']))],
    ['without a word', all(rule('words', 'none', ['dong']))],
    [
      'conditions that say nothing',
      some(
        rule('topics', 'any'),
        rule('words', 'none', ['´ ']),
        rule('reviewed', 'any', [1e9]),
        rule('status', 'any', ['new'], true),
        rule('priority', 'any', ['low']),
      ),
    ],
  ])('finds the same questions in the app and here: %s', async (_, advanced) => {
    const expected = filterQuestions(allQuestions, { ...EMPTY_QUESTION_FILTER, advanced });
    expect(expected).not.toEqual([]);
    expect(expected.length).toBeLessThan(
      filterQuestions(allQuestions, EMPTY_QUESTION_FILTER).length,
    );
    const found = await list<Question>(`/questions?${asParameter(advanced)}`);
    expect(idsOf(found)).toEqual(idsOf(expected));
  });

  it.each<[string, Conditions<ConceptField>]>([
    ['connected or written', some(rule('connections', 'filled'), rule('document', 'filled'))],
    ['not connected', all(rule('connections', 'empty'), rule('status', 'any', ['new']))],
    ['without a text', all(rule('document', 'empty'), rule('priority', 'none', ['low']))],
    ['words', all(rule('words', 'any', ['cpt_1']), rule('topics', 'filled'))],
  ])('finds the same concepts in the app and here: %s', async (_, advanced) => {
    const connected = new Set<string>(CONNECTED.flat());
    const expected = filterConcepts(allConcepts, { ...EMPTY_CONCEPT_FILTER, advanced }, (id) =>
      connected.has(id),
    );
    expect(expected).not.toEqual([]);
    const found = await list<Concept>(`/concepts?${asParameter(advanced)}`);
    expect(idsOf(found)).toEqual(idsOf(expected));
  });

  it('applies in addition, and words can be asked for alone', async () => {
    const filter = { ...EMPTY_QUESTION_FILTER, text: 'dong 1', topicIds: ['top_0'] };
    const advanced = all<QuestionField>(rule('confidence', 'none', [4]));
    const expected = filterQuestions(allQuestions, { ...filter, advanced });
    expect(expected).not.toEqual([]);
    const query = `topicIds=top_0&text=${encodeURIComponent('Đồng 1')}`;
    const found = await list<Question>(`/questions?${query}&${asParameter(advanced)}`);
    expect(idsOf(found)).toEqual(idsOf(expected));
  });

  it.each([
    ['no JSON', '{'],
    ['another form', '[]'],
    ['an unknown field', JSON.stringify(all(rule('color', 'any', ['red'])))],
    ['a comparison that does not fit', JSON.stringify(all(rule('status', 'empty')))],
    [
      'too many conditions',
      JSON.stringify(all(...Array.from({ length: 31 }, () => rule('topics', 'empty')))),
    ],
  ])('refuses %s', async (_, advanced) => {
    const response = await program.send(
      'GET',
      `/questions?advanced=${encodeURIComponent(advanced)}`,
    );
    expect(response.status).toBe(400);
  });
});

describe('boards', () => {
  it.each<[string, Partial<BoardFilter>]>([
    ['topicIds=top_0,top_2', { topicIds: ['top_0', 'top_2'] }],
    ['topicIds=top_1&topicMatch=none', { topicIds: ['top_1'], topicMatch: 'none' }],
    ['topicMatch=empty', { topicMatch: 'empty' }],
    ['conceptIds=cpt_1,cpt_3', { conceptIds: ['cpt_1', 'cpt_3'] }],
    ['conceptIds=cpt_2&conceptMatch=none', { conceptIds: ['cpt_2'], conceptMatch: 'none' }],
    ['conceptMatch=none', { conceptMatch: 'none' }],
    ['conceptMatch=empty', { conceptMatch: 'empty' }],
    ['conceptMatch=filled', { conceptMatch: 'filled' }],
    ['text=dong', { text: 'dong' }],
    ['priority=high,low', { priorities: ['high', 'low'] }],
    ['priority=medium&topicMatch=filled', { priorities: ['medium'], topicMatch: 'filled' }],
    ...DATES,
    ...[
      all<BoardField>(rule('priority', 'none', ['high']), rule('topics', 'filled')),
      all<BoardField>(rule('concepts', 'any', ['cpt_2']), rule('topics', 'none', ['top_1'])),
      some<BoardField>(rule('concepts', 'empty'), rule('words', 'any', ['Đồng'])),
    ].map((advanced): [string, Partial<BoardFilter>] => [asParameter(advanced), { advanced }]),
  ])('with %s are those that the app shows', async (query, filter) => {
    const expected = filterBoards(
      valuesOf<Board>(boards),
      { ...EMPTY_BOARD_FILTER, ...filter },
      (id) => CONTENTS[id]!,
    );
    expect(expected).not.toEqual([]);
    const { items } = await program.ask<{ items: Board[] }>('GET', `/boards?${query}`);
    expect(idsOf(items)).toEqual(idsOf(expected));
  });
});

describe('practice', () => {
  it('has the questions and the order of the app', async () => {
    const expected = questionsForPractice(allQuestions, {
      topicIds: ['top_0'],
      focus: 'weak',
      order: 'weakest',
    });
    const found = await list<Question>(
      '/questions?topicIds=top_0&needsPractice=true&sort=practice',
    );
    expect(idsOf(found)).toEqual(idsOf(expected));
    // Among questions that are equal in all of this, the app mixes the topics by chance.
    const importance = ({ confidence, priority, lastReviewedAt }: Question) => ({
      confidence,
      priority,
      lastReviewedAt,
    });
    expect(found.map(importance)).toEqual(expected.map(importance));
  });

  it('is counted for each topic as in the app', async () => {
    const { topics } = await program.ask<Overview>('GET', '/overview');
    expect(topics).toHaveLength(TOPICS.length);
    for (const counted of topics) {
      const filter = { ...EMPTY_QUESTION_FILTER, topicIds: [counted.id] };
      const readiness = readinessOf(filterQuestions(allQuestions, filter));
      expect(counted).toMatchObject({
        questions: readiness.total,
        needsPractice: readiness.weak,
        notRated: readiness.byConfidence[0],
        lastReviewedAt: readiness.lastReviewedAt,
      });
    }
  });
});
