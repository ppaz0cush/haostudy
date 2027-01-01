import { env } from 'cloudflare:workers';
import { expect, it, vi } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import { drawing } from '../testing/records';

interface Schema {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  enum?: unknown[];
  example?: unknown;
}
interface Parameter {
  $ref?: string;
  name: string;
  in: string;
  schema: Schema;
}
interface Operation {
  parameters?: Parameter[];
  requestBody?: { content: Record<string, { schema: Schema }> };
}
interface Description {
  paths: Record<string, Record<string, Operation>>;
}

const ROUNDS = 12;
const ODD_TEXTS = [
  '',
  'a\0b',
  "'; --",
  '%_"\\',
  '😀'.repeat(200),
  'x'.repeat(20_000),
  'cpt_gone',
  '*',
];
const ODD_NUMBERS = [0, -1, 1.5, 1e308, 2 ** 53];
const ODD_THINGS: unknown[] = [null, true, [], {}, [[]], [null], { toString: 1 }];
const ODD: readonly unknown[] = [...ODD_TEXTS, ...ODD_NUMBERS, ...ODD_THINGS];

/**
 * The same sequence every time, so that a failure can be repeated. Each request begins one of its own. Otherwise a new route
 * would change all others, and somebody would look for an old mistake of theirs in what he has just written.
 */
let state = 0;
const beginSequence = (seed: string) => {
  state = Array.from(seed, (letter) => letter.charCodeAt(0)).reduce(
    (hash, code) => (hash * 31 + code) >>> 0,
    7,
  );
};
const next = () => (state = (state * 1_664_525 + 1_013_904_223) >>> 0) / 2 ** 32;
const chance = (share: number) => next() < share;
const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;

/** Whatever has "Id" in its name gets the id of something that exists, most of the time. */
type Ids = Record<
  'concept' | 'topic' | 'kind' | 'line' | 'field' | 'folder' | 'table-view' | 'drawing',
  string[]
>;
const typeOf = (name: string): keyof Ids | undefined => {
  if (/^(concept|source|target)Ids?$|^of$/.test(name)) return 'concept';
  if (/^(parentId|newTopicIds)$/.test(name)) return 'topic';
  if (name === 'tableViewId') return 'table-view';
  const [, type] = /^(topic|kind|folder)Ids?$/.exec(name) ?? [];
  return type as keyof Ids | undefined;
};

function createRequests(description: Description, ids: Ids) {
  const resolve = <T extends { $ref?: string }>(part: T): T =>
    part.$ref
      ? (part.$ref
          .split('/')
          .slice(1)
          .reduce(
            (found, key) => (found as Record<string, unknown>)[key],
            description as unknown,
          ) as T)
      : part;

  /** Something that fits to a schema, except for a few places in it. */
  const invent = (part: Schema = {}, name = ''): unknown => {
    if (chance(0.06)) return pick(ODD);
    const schema = resolve(part);
    const type = pick([schema.type ?? 'object'].flat());
    const owner = typeOf(name);
    if (type === 'string' && owner) return pick(ids[owner]);
    if (schema.example !== undefined && chance(0.3)) return schema.example;
    if (schema.anyOf) return invent(pick(schema.anyOf), name);
    if (schema.enum) return pick(schema.enum);
    if (type === 'array')
      return Array.from({ length: pick([0, 1, 2, 5]) }, () => invent(schema.items, name));
    if (type === 'integer' || type === 'number') return pick([0, 1, 5, 100, -20]);
    if (type === 'boolean') return chance(0.5);
    if (type === 'string')
      return pick(['Words', '# Title\n\n- a\n  - b', '| a |\n|---|\n| 1 |', '```\n']);
    const fields = Object.entries(schema.properties ?? {}).filter(
      ([key]) => schema.required?.includes(key) || chance(0.4),
    );
    return Object.fromEntries(fields.map(([key, value]) => [key, invent(value, key)]));
  };

  const asText = (value: unknown) =>
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  return (path: string, { parameters = [], requestBody }: Operation) => {
    const kind = /^\/([\w-]+?)s?\//.exec(path)?.[1] ?? '';
    const own =
      kind === 'line-kind' ? 'kind' : kind === 'document' ? 'concept' : (kind as keyof Ids);
    const address = path.replaceAll(/\{(\w+)\}/g, (_, name: string) =>
      encodeURIComponent(
        chance(0.05) ? asText(pick(ODD)) : pick(ids[name === 'id' ? own : 'concept'] ?? ['x']),
      ),
    );
    const query = new URLSearchParams(
      parameters
        .map(resolve)
        .filter((parameter) => parameter.in === 'query' && chance(0.4))
        .map((parameter) => [parameter.name, asText(invent(parameter.schema, parameter.name))]),
    );
    const schema = requestBody?.content['application/json']?.schema;
    return { address: `${address}?${query.toString()}`, body: schema && invent(schema) };
  };
}

async function fill(program: Program): Promise<Ids> {
  const create = (path: string, contents: object[]) =>
    Promise.all(contents.map((content) => program.create(path, content)));
  const topic = await create('/topics', [{ name: 'A' }, { name: 'B' }]);
  const text = { markdown: '# Title\n\nSome **words**\n\n- a\n  - b' };
  const concept = await create('/concepts', [
    { title: 'A', topicIds: topic, document: text },
    { title: 'B', document: text },
    { title: 'C' },
    { title: 'D' },
  ]);
  const line = [
    await program.connect(concept[0]!, concept[1]!),
    await program.connect(concept[1]!, concept[2]!),
  ];
  const field = await create('/fields', [
    { name: 'Hard', holds: 'choices', choices: [{ name: 'yes' }] },
    { name: 'Minutes', holds: 'number' },
  ]);
  const folder = await create('/folders', [{ name: 'A' }]);
  const views = await create('/table-views', [{ name: 'All', folderId: folder[0] }]);
  await program.store([drawing('drw_1')]);
  return {
    topic,
    concept,
    kind: ['rlt_related'],
    line,
    field,
    folder,
    'table-view': views,
    drawing: ['drw_1'],
  };
}

it('no request of a program leads to an internal error, however odd it is', async () => {
  // Every refused request is logged.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const program = await startProgram();
  const description = await program.ask<Description>('GET', '/openapi.json');
  const createRequest = createRequests(description, await fill(program));
  const routes = Object.entries(description.paths)
    .filter(([path]) => !/^\/(account|workspaces?|files)\b/.test(path))
    .flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, operation]) => ({ path, method, operation })),
    );
  const failures: unknown[] = [];
  let carriedOut = 0;
  for (let round = 0; round < ROUNDS; round++) {
    for (const { path, method, operation } of routes) {
      beginSequence(`${round} ${method} ${path}`);
      if (method === 'delete' && chance(0.7)) continue;
      const { address, body } = createRequest(path, operation);
      const response = await program.send(method.toUpperCase(), address, body);
      if (response.ok) carriedOut++;
      if (response.status >= 500)
        failures.push({ method, address, body, answer: await response.text() });
    }
  }
  expect(failures).toEqual([]);
  expect(carriedOut).toBeGreaterThan(150);
  const { results } = await env.DB.prepare('PRAGMA foreign_key_check').all();
  expect(results).toEqual([]);
});
