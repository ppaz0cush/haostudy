import { beforeAll, describe, expect, it } from 'vitest';
import type { TableName } from '@/contract';
import { CHOICES } from '@/domain';
import { startAi } from '../../testing/ai';
import { signedInClient } from '../../testing/client';
import { ONE_OF_EACH, storeOneOfEach } from '../../testing/one-of-each';
import { readApi, type Api } from '../../testing/openapi';
import { startProgram } from '../../testing/program';
import type { ListKind } from '../lists';
import { isTold } from '../names';
import { TOOLS } from '../tools';
import { NO_OUTPUT, NOT_CHANGEABLE } from './exceptions';

type Answer = Record<string, unknown>;
const TABLES = Object.keys(ONE_OF_EACH) as TableName[];

/** How list_records is asked for each kind of record. The compiler asks for a new one. Texts belong to something else. */
const LISTED: Record<TableName, ({ kind: ListKind } & Answer) | null> = {
  concepts: { kind: 'concepts' },
  topics: { kind: 'topics' },
  relationships: { kind: 'lines' },
  relationshipTypes: { kind: 'line_kinds' },
  fields: { kind: 'fields' },
  choices: null,
  folders: { kind: 'folders' },
  tableViews: { kind: 'table_views' },
  practiceResults: { kind: 'results', conceptId: 'cpt_1' },
  drawings: { kind: 'drawings' },
  attachments: { kind: 'files' },
  documents: null,
};

/** Where the API changes each kind of record. Null: nowhere, and NOT_CHANGEABLE says why. */
const CHANGED_AT: Record<TableName, string | null> = {
  concepts: '/concepts',
  topics: '/topics',
  relationships: '/lines',
  relationshipTypes: '/line-kinds',
  fields: '/fields',
  choices: '/fields',
  folders: '/folders',
  tableViews: '/table-views',
  practiceResults: '/results',
  documents: '/documents/{id}',
  drawings: null,
  attachments: null,
};

/** What an AI finds, or sends, under another name than the record has. */
const SAID_AS: Readonly<Record<string, string>> = {
  'relationships.sourceId': 'source',
  'relationships.targetId': 'target',
  'relationships.typeId': 'kindId',
  'concepts.values': 'fields',
  'concepts.lastResult': 'result',
  'concepts.typeId': 'type',
  'tableViews.layout': 'sortBy',
  'tableViews.defaults': 'newConcepts',
  'documents.blocks': 'blocks',
  'drawings.content': 'text',
  'drawings.preview': 'picture',
  'drawings.conflicts': 'otherVersions',
};
const nameOf = (table: TableName, field: string) => SAID_AS[`${table}.${field}`] ?? field;
/** What is in the answers in one piece can be sent in several. */
const SENT_AS: Readonly<Record<string, string>> = {
  'relationships.sourceId': 'sourceId',
  'relationships.targetId': 'targetId',
  'tableViews.filter': 'where',
  'tableViews.defaults': 'newType',
  'practiceResults.rating': 'rating',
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
  preview_deletion: [{ conceptIds: ['cpt_1'] }],
  get_settings: [{}],
  save_render_page: [{ job: 'Test', title: 'Kafka', html: '<!doctype html>' }],
  list_render_pages: [{}],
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
  await (await signedInClient()).ask('PUT', '/sharing/cpt_1');
  ai = await startAi('write');
});

it('every kind of record can be read or changed by an AI', () => {
  expect(TABLES.filter((table) => !LISTED[table] && !CHANGED_AT[table])).toEqual([]);
});

it('everything that a tool can change says its version, without which the tool refuses', async () => {
  const without: TableName[] = [];
  for (const table of TABLES) {
    const { metadata } = await ai.ask('fetch', { id: ONE_OF_EACH[table].id });
    if (!('version' in metadata)) without.push(table);
  }
  // A file never changes.
  expect(without).toEqual(['attachments']);
});

describe('every property', () => {
  it('of a record can be read by an AI', async () => {
    const forgotten: string[] = [];
    for (const table of TABLES) {
      const { id } = ONE_OF_EACH[table];
      const { metadata, ...fetched } = await ai.ask('fetch', { id });
      const { items = [] } = LISTED[table] ? await ai.ask('list_records', LISTED[table]) : {};
      const listed = (items as Answer[]).find((item) => item['id'] === id);
      const text = table === 'documents' ? await ai.ask('read_text', { id, format: 'blocks' }) : {};
      const told = { ...fetched, ...metadata, ...listed, ...text };
      forgotten.push(
        ...Object.keys(ONE_OF_EACH[table])
          .filter((field) => isTold(table, field))
          .filter((field) => !(nameOf(table, field) in told))
          .map((field) => `${table}.${field}`),
      );
    }
    expect(
      forgotten,
      `The app keeps this, and an AI never hears of it. Let the API answer it (server/<kind>/schema.ts), then list_records has it too, and tell it in fetch (server/ai/things).
Only if it means nothing to the user, write the reason in NOT_TOLD (server/ai/names.ts)`,
    ).toEqual([]);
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
        .filter(
          (field) =>
            names.has(SENT_AS[`${table}.${field}`] ?? nameOf(table, field)) ===
            field in (NOT_CHANGEABLE[table] ?? {}),
        )
        .map((field) => `${table}.${field}`);
    });
    expect(
      wrong,
      `The app can change this, and the API cannot. Let a route change it, and the tool that covers the route.
If nobody ever changes it, write the reason in NOT_CHANGEABLE (server/ai/complete/exceptions.ts). And if it stands there although it can be changed, take it away`,
    ).toEqual([]);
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
    // Another one has its name, so it gets a number when it is back.
    const { id } = ONE_OF_EACH.concepts;
    await ai.ask('delete_records', { job: 'Test', records: [{ type: 'concept', id }] });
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
          .filter((name) => !said.includes(`"${name}":`) && !(name in NO_OUTPUT))
          .map((name) => `${operation.route}: ${name}`);
      });
    expect(
      missing,
      `The API says this, and no tool does. Let the tool that covers the route say it, with an example in EXAMPLES that shows it.
Or write in NO_OUTPUT (server/ai/complete/exceptions.ts) why an AI does not need it`,
    ).toEqual([]);
  });
});

it('every setting is told, with what can be chosen', async () => {
  const { settings } = await ai.ask('get_settings');
  expect((settings as Answer[]).map(({ name }) => name)).toEqual(Object.keys(CHOICES));
});
