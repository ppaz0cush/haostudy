import { describe, expect, it } from 'vitest';
import { readToolList } from '../testing/ai';

type Schema = Record<string, unknown>;

/** Everything inside of a schema. */
const within = (value: unknown): Schema[] =>
  typeof value === 'object' && value !== null
    ? [value as Schema, ...Object.values(value).flatMap(within)]
    : [];

const { tools, instructions } = await readToolList();
const all = JSON.stringify(tools);

describe('what an AI is told about the tools', () => {
  it('is not more than all of them can take', () => {
    // Some AIs cut off a description, or leave out tools when the whole list is too long.
    expect(tools.filter(({ description = '' }) => description.length > 2_000)).toEqual([]);
    expect(all.length).toBeLessThan(80_000);
  });

  it('has inputs that every AI understands, each of them explained', () => {
    for (const { name, inputSchema } of tools) {
      const properties = Object.entries(inputSchema.properties ?? {}) as [string, Schema][];
      const unexplained = properties.filter(([, { description }]) => !description);
      expect(unexplained, `${name}: explain these inputs`).toEqual([]);
      const nested = properties.filter(([, input]) =>
        within({ ...input, items: undefined }).some(
          (part) => '$ref' in part || 'properties' in part || 'oneOf' in part || 'allOf' in part,
        ),
      );
      expect(nested, `${name}: only words, numbers, and lists, no objects in objects`).toEqual([]);
    }
  });

  it('allows something new in the answers', () => {
    const closed = tools.filter(({ outputSchema }) =>
      within(outputSchema).some((part) => part['additionalProperties'] === false),
    );
    expect(closed, 'Use z.looseObject for `output`, see server/ai/tool.ts').toEqual([]);
  });

  it('names tools that exist, and nothing of the API', () => {
    const names = tools.map(({ name }) => name);
    const named = `${instructions} ${all}`.match(
      /\b(get|list|read|find|save|create|edit|change|record|upload|undo|delete|restore)_\w+/g,
    )!;
    expect(
      named.filter((name) => !names.includes(name)),
      'An AI would look for these tools',
    ).toEqual([]);
    expect(all, 'No tool has this route in `covers`').not.toMatch(
      /\b(GET|POST|PATCH|PUT|DELETE) \//,
    );
  });
});
