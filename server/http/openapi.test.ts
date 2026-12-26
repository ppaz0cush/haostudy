import { beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '../testing/client';

type Schema = Record<string, unknown>;
interface Parameter {
  $ref?: string;
  name: string;
  in: string;
  description?: string;
}
interface Operation {
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: Parameter[];
  requestBody?: { content: Record<string, { schema: Schema }> };
  responses: Record<string, { $ref?: string; content?: Record<string, { schema: Schema }> }>;
}
interface Document {
  tags: { name: string; description: string }[];
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, Schema>;
    parameters: Record<string, Parameter>;
    responses: Record<string, Operation['responses'][string]>;
  };
}

/** These are for the app itself. Everything else is for programs that know nothing but this document. */
const FOR_THE_APP = ['Synchronization', 'Settings', 'Account', 'Maintenance', 'History and trash'];

let document: Document;
let all: (Operation & { route: string })[];
let forPrograms: typeof all;

beforeAll(async () => {
  document = await createClient().ask<Document>('GET', '/openapi.json');
  all = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      ...operation,
      route: `${method.toUpperCase()} ${path}`,
    })),
  );
  forPrograms = all.filter(({ tags }) => !tags?.some((tag) => FOR_THE_APP.includes(tag)));
});

/** The routes for which something is missing. */
const without = (operations: typeof all, has: (operation: Operation) => unknown): string[] =>
  operations.filter((operation) => !has(operation)).map(({ route }) => route);

const nameOf = (reference: unknown): string => String(reference).split('/').at(-1)!;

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
    const unexplained = forPrograms.flatMap(({ route, parameters = [] }) =>
      parameters
        .map(({ $ref, ...own }) => ($ref ? document.components.parameters[nameOf($ref)]! : own))
        .filter(({ description }) => !description)
        .map(({ name }) => `${route}: ${name}`),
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
    // About 35,000 tokens.
    expect(JSON.stringify(document).length).toBeLessThan(150_000);
  });
});
