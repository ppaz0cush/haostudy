import { beforeAll, describe, expect, it } from 'vitest';
import type { TableName } from '@/contract';
import {
  CHOICES,
  type BoardFilter,
  type ConceptFilter,
  type Conditions,
  type QuestionFilter,
} from '@/domain';
import { startAi } from '../../testing/ai';
import { ONE_OF_EACH, storeOneOfEach } from '../../testing/one-of-each';
import { readApi, type Api } from '../../testing/openapi';
import { startProgram } from '../../testing/program';
import { filterOf, LISTS, viewFilterOf, type ListKind } from '../lists';
import { saveViewTool } from '../tools/save-view';
import { isTold, nameInApi } from '../names';
import { TOOLS } from '../tools';
import { NO_OUTPUT, NOT_CHANGEABLE } from './exceptions';
import { AS_PLANNED, compareWithPlan, NOT_YET } from '../../../tests/not-yet';

type Answer = Record<string, unknown>;
const ALL_TABLES = Object.keys(ONE_OF_EACH) as TableName[];
const TABLES = ALL_TABLES.filter((table) => !(table in NOT_YET.records));

/** How list_records is asked for each kind of record. The compiler asks for a new one. Texts belong to something else. */
const LISTED: Record<TableName, ({ kind: ListKind } & Answer) | null> = {
  concepts: { kind: 'concepts', archived: 'any' },
  questions: { kind: 'questions', archived: 'any' },
  topics: { kind: 'topics' },
  subpages: { kind: 'subpages' },
  relationships: { kind: 'connections' },
  relationshipTypes: { kind: 'connection_kinds' },
  boards: { kind: 'boards' },
  boardFrames: { kind: 'board_frames', boardId: 'brd_1' },
  boardNodes: { kind: 'board_nodes', boardId: 'brd_1' },
  questionReviews: { kind: 'reviews', questionId: 'qst_1' },
  attempts: { kind: 'attempts', questionId: 'qst_1' },
  savedViews: { kind: 'views' },
  templates: { kind: 'templates' },
  drawings: { kind: 'drawings' },
  attachments: { kind: 'files' },
  documents: null,
  fields: null,
  choices: null,
  folders: null,
  tableViews: null,
  practiceResults: null,
};

/** Where the API changes each kind of record. Null: nowhere, and NOT_CHANGEABLE says why. */
const CHANGED_AT: Record<TableName, string | null> = {
  concepts: '/concepts',
  questions: '/questions',
  topics: '/topics',
  subpages: '/subpages',
  relationships: null,
  relationshipTypes: '/connection-kinds',
  boards: '/boards',
  boardFrames: null,
  boardNodes: null,
  questionReviews: '/questions/{id}/reviews',
  documents: '/documents/{id}',
  attempts: null,
  savedViews: '/views',
  templates: '/templates',
  drawings: null,
  attachments: null,
  fields: null,
  choices: null,
  folders: null,
  tableViews: null,
  practiceResults: null,
};

/** What an AI finds under another name than in the API. */
const SAID_AS: Readonly<Record<string, string>> = {
  sourceId: 'source',
  targetId: 'target',
  content: 'text',
  preview: 'picture',
  conflicts: 'otherVersions',
};

/** Something to ask each tool, so that its answer has everything that it can have. */
const EXAMPLES: Readonly<Record<string, readonly object[]>> = {
  get_overview: [{}],
  search: [{ query: 'cache' }],
  fetch: TABLES.map((table) => ({ id: ONE_OF_EACH[table].id })),
  list_records: [
    ...Object.values(LISTED).flatMap((input) => input ?? []),
    { kind: 'mentions', of: 'cpt_2' },
  ],
  read_text: [{ id: 'cpt_1' }, { id: 'cpt_1', format: 'blocks' }],
  get_graph: [{ of: 'cpt_1' }],
  get_file: [{ id: 'att_1' }],
  get_history: [{ id: 'cpt_1' }],
  list_trash: [{}],
  preview_deletion: [{ boardIds: ['brd_1'] }],
  get_settings: [{}],
  edit_text: [
    { job: 'Test', id: 'cpt_1', changes: [{ action: 'add_at_end', markdown: 'Another one' }] },
  ],
  delete_records: [{ job: 'Test', records: [{ type: 'topic', id: 'top_1' }] }],
};

let api: Api;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeAll(async () => {
  api = await readApi();
  await storeOneOfEach(await startProgram());
  ai = await startAi('write');
});

it('every kind of record can be read or changed by an AI', () => {
  const unknown = ALL_TABLES.filter((table) => !LISTED[table] && !CHANGED_AT[table]);
  expect(compareWithPlan('records', unknown)).toEqual(AS_PLANNED);
});

it('everything that a tool can change says its version, without which the tool refuses', async () => {
  const without: TableName[] = [];
  for (const table of TABLES) {
    const { metadata } = await ai.ask('fetch', { id: ONE_OF_EACH[table].id });
    if (!('version' in metadata)) without.push(table);
  }
  // Files, practice and attempts stay as they are, and only the user changes what is on a board.
  expect(without.toSorted()).toEqual([
    'attachments',
    'attempts',
    'boardFrames',
    'boardNodes',
    'questionReviews',
  ]);
});

describe('every property', () => {
  it('of a record can be read by an AI', async () => {
    const forgotten: string[] = [];
    for (const table of TABLES) {
      const { id } = ONE_OF_EACH[table];
      const { metadata, ...fetched } = await ai.ask('fetch', { id });
      const { items = [] } = LISTED[table] ? await ai.ask('list_records', LISTED[table]) : {};
      const listed = (items as Answer[]).find((item) => item['id'] === id);
      const text = LISTED[table] ? {} : await ai.ask('read_text', { id, format: 'blocks' });
      const told = { ...fetched, ...metadata, ...listed, ...text };
      forgotten.push(
        ...Object.keys(ONE_OF_EACH[table])
          .filter((field) => isTold(table, field))
          .filter((field) => !((SAID_AS[field] ?? nameInApi(field)) in told))
          .map((field) => `${table}.${field}`),
      );
    }
    expect(
      compareWithPlan('read', forgotten),
      `The app keeps this, and an AI never hears of it. Let the API answer it (server/<kind>/schema.ts), then list_records has it too, and tell it in fetch (server/ai/things).
Only if it means nothing to the user, write the reason in NOT_TOLD (server/ai/names.ts)`,
    ).toEqual(AS_PLANNED);
  });

  it('of a record can be changed over the API, or has a reason why not', () => {
    const wrong = TABLES.flatMap((table) => {
      const changing = api.all.filter(({ route }) => {
        const [method, path] = route.split(' ');
        return (
          method !== 'GET' && CHANGED_AT[table] && `${path}/`.startsWith(`${CHANGED_AT[table]}/`)
        );
      });
      const names = new Set(changing.flatMap(api.inputsOf));
      return Object.keys(ONE_OF_EACH[table])
        .filter(
          (field) => isTold(table, field) && !['id', 'createdAt', 'updatedAt'].includes(field),
        )
        .filter((field) => names.has(nameInApi(field)) === field in (NOT_CHANGEABLE[table] ?? {}))
        .map((field) => `${table}.${field}`);
    });
    expect(
      compareWithPlan('changed', wrong),
      `The app can change this, and the API cannot. Let a route change it, and the tool that covers the route.
If nobody ever changes it, write the reason in NOT_CHANGEABLE (server/ai/complete/exceptions.ts). And if it stands there although it can be changed, take it away`,
    ).toEqual(AS_PLANNED);
  });

  it('that the API answers is in the answer of a tool as well', async () => {
    const answers: Answer[] = [];
    // One after the other, because the last ones change something.
    for (const [name, inputs] of Object.entries(EXAMPLES)) {
      for (const input of inputs) answers.push(await ai.ask(name, input));
    }
    // What was done above, undone.
    const activity = await ai.ask('list_ai_activity');
    const { id: job } = (activity['items'] as Answer[])[0]!;
    answers.push(activity, await ai.ask('list_ai_activity', { job: job as string }));
    answers.push(await ai.ask('undo_ai_job', { job: job as string }));
    await ai.ask('delete_records', EXAMPLES['delete_records']![0]);
    const [entry] = (await ai.ask('list_trash'))['entries'] as Answer[];
    answers.push(await ai.ask('restore', { job: 'Test', entry: entry!['entry'] }));
    // The text of a drawing is JSON, too.
    const said = JSON.stringify(answers).replaceAll('\\"', '"');
    expect(said, 'An AI has tools, and no routes').not.toMatch(/\b(GET|POST|PATCH|PUT|DELETE) \//);
    const covered: readonly string[] = TOOLS.flatMap(({ covers }) => covers);
    const missing = api.all
      .filter(({ route }) => covered.includes(route))
      .flatMap((operation) => {
        const names = new Set(api.outputsOf(operation));
        return [...names]
          .filter((name) => !said.includes(`"${SAID_AS[name] ?? name}":`) && !(name in NO_OUTPUT))
          .map((name) => `${operation.route}: ${name}`);
      });
    expect(
      compareWithPlan('answers', missing),
      `The API says this, and no tool does. Let the tool that covers the route say it, with an example in EXAMPLES that shows it.
Or write in NO_OUTPUT (server/ai/complete/exceptions.ts) why an AI does not need it`,
    ).toEqual(AS_PLANNED);
  });
});

it('every setting is told, with what can be chosen', async () => {
  const { settings } = await ai.ask('get_settings');
  expect((settings as Answer[]).map(({ name }) => name)).toEqual(Object.keys(CHOICES));
});

it('every filter of a saved view is one that list_records has', () => {
  const advanced: Conditions<'topics'> = {
    combinator: 'and',
    rules: [{ field: 'topics', operator: 'filled', value: [], muted: false }],
  };
  const shared = {
    text: 'x',
    topicIds: ['x'],
    topicMatch: 'none' as const,
    updated: { type: 'last' as const, days: 7 },
    created: { type: 'between' as const, from: '2026-01-02', to: null },
    advanced,
  };
  // The compiler asks for a new filter.
  const chosen: {
    concepts: Required<ConceptFilter>;
    questions: Required<QuestionFilter>;
    boards: Required<BoardFilter>;
  } = {
    concepts: {
      ...shared,
      archived: true,
      statuses: ['new'],
      priorities: ['low'],
      document: 'with',
      connections: 'isolated',
    },
    questions: {
      ...shared,
      archived: true,
      conceptIds: ['x'],
      conceptMatch: 'none',
      statuses: ['new'],
      priorities: ['low'],
      confidences: [0],
      notReviewedForDays: 7,
      answer: 'with',
    },
    boards: { ...shared, conceptIds: ['x'], conceptMatch: 'none', priorities: ['low'] },
  };
  const lost = Object.entries(chosen).flatMap(([kind, filter]) => {
    const names = Object.keys(filterOf({ filter, subpageIds: ['x'] }));
    return names.filter((name) => !LISTS[kind as ListKind].filters.includes(name));
  });
  expect(
    lost,
    'An AI cannot see what such a view shows. Say in filterOf (server/ai/lists.ts) what this filter is called in the API',
  ).toEqual([]);
  for (const filter of Object.values(chosen)) {
    const told = filterOf({ filter, subpageIds: [] });
    expect(viewFilterOf(told), 'Let viewFilterOf and save_view know this filter').toEqual(filter);
    expect(Object.keys(told).filter((name) => !(name in saveViewTool.input.shape))).toEqual([]);
  }
});
