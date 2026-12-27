import { beforeAll, describe, expect, it } from 'vitest';
import {
  isForTheApp,
  nameOf,
  readApi,
  type Api,
  type Operation,
  type Schema,
} from '../testing/openapi';

let document: Api['document'];
let all: Api['all'];
let forPrograms: typeof all;

beforeAll(async () => {
  ({ document, all } = await readApi());
  forPrograms = all.filter((operation) => !isForTheApp(operation));
});

/** The routes for which something is missing. */
const without = (operations: typeof all, has: (operation: Operation) => unknown): string[] =>
  operations.filter((operation) => !has(operation)).map(({ route }) => route);

/** Everything inside of a schema, without following references. */
const within = (value: unknown): Schema[] =>
  typeof value === 'object' && value !== null
    ? [value as Schema, ...Object.values(value).flatMap(within)]
    : [];

describe('the description for programs', () => {
  it('says what every route does and belongs to', () => {
    const tags = document.tags.map(({ name }) => name);
    expect(forPrograms.length).toBeGreaterThan(50);
    expect(without(all, ({ summary }) => summary)).toEqual([]);
    expect(without(all, (route) => route.tags?.every((tag) => tags.includes(tag)))).toEqual([]);
    expect(without(forPrograms, ({ description }) => description)).toEqual([]);
  });

  it('explains every parameter', () => {
    const unexplained = forPrograms.flatMap(({ route, parameters }) =>
      parameters.filter(({ description }) => !description).map(({ name }) => `${route}: ${name}`),
    );
    expect(unexplained).toEqual([]);
  });

  it('shows what is sent and answered, with an example', () => {
    const { schemas } = document.components;
    /** Pages, and changes of several things at once, consist of something that has an example. */
    const hasExample = (schema: Schema): boolean =>
      'example' in schema ||
      within(schema).some(({ $ref }) => $ref && 'example' in schemas[nameOf($ref)]!);
    const contents = forPrograms.flatMap(({ route, requestBody, responses }) => [
      ...Object.entries(requestBody?.content ?? {}).map(
        (entry) => [`${route} body`, entry] as const,
      ),
      ...Object.entries(responses['200']?.content ?? {}).map((entry) => [route, entry] as const),
    ]);
    const vague = contents
      .filter(([, [type, { schema }]]) => type === 'application/json' && !hasExample(schema))
      .map(([where]) => where);
    expect(contents.length).toBeGreaterThan(70);
    expect(vague).toEqual([]);
  });

  it('refers to nothing that is missing', () => {
    const there = Object.entries(document.components).flatMap(([kind, named]) =>
      Object.keys(named).map((name) => `#/components/${kind}/${name}`),
    );
    const missing = within(document)
      .flatMap(({ $ref }) => (typeof $ref === 'string' ? [$ref] : []))
      .filter((reference) => !there.includes(reference));
    expect(missing).toEqual([]);
  });

  it('is small enough to be read as a whole', () => {
    // About 47,000 tokens. It is for whoever writes a program: AIs that are connected have tools instead (server/ai).
    expect(JSON.stringify(document).length).toBeLessThan(200_000);
  });
});
