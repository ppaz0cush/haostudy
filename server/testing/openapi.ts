import { createClient } from './client';

export type Schema = Record<string, unknown>;
interface Parameter {
  $ref?: string;
  name: string;
  in: string;
  description?: string;
}
export interface Operation {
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
const FOR_THE_APP = [
  'Synchronization',
  'Settings',
  'Render',
  'Sharing',
  'Account',
  'Maintenance',
  'History and trash',
];

export const isForTheApp = ({ tags = [] }: Operation): boolean =>
  tags.some((tag) => FOR_THE_APP.includes(tag));

export const nameOf = (reference: unknown): string => String(reference).split('/').at(-1)!;

/** The API as it describes itself to programs. */
export async function readApi() {
  const document = await createClient().ask<Document>('GET', '/openapi.json');
  const { parameters: shared, schemas } = document.components;
  const all = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      ...operation,
      route: `${method.toUpperCase()} ${path}`,
      parameters: (operation.parameters ?? []).map(({ $ref, ...own }) =>
        $ref ? shared[nameOf($ref)]! : own,
      ),
    })),
  );

  /** The names of everything that a schema can have, at any depth. */
  const namesIn = (schema: unknown, seen: readonly string[] = []): string[] => {
    if (typeof schema !== 'object' || schema === null) return [];
    const { $ref, properties = {}, ...rest } = schema as Schema;
    const inside = [...Object.values(properties as Schema), ...Object.values(rest)];
    const name = $ref ? nameOf($ref) : '';
    return [
      ...Object.keys(properties as Schema),
      ...inside.flatMap((one) => namesIn(one, seen)),
      // Some have themselves inside, like a block of a text.
      ...(name && !seen.includes(name) ? namesIn(schemas[name], [...seen, name]) : []),
    ];
  };

  return {
    document,
    all,
    namesIn,
    /**
     * What a request can say. Not what stands in its header: that makes sure that nothing happens twice, or to something that has changed
     * since, and nobody has to think of it.
     */
    inputsOf: ({ parameters, requestBody }: (typeof all)[number]): string[] => [
      ...parameters.flatMap((one) => (one.in === 'query' ? [one.name] : [])),
      ...Object.values(requestBody?.content ?? {}).flatMap(({ schema }) => namesIn(schema)),
    ],
    /** What it answers when everything is well. */
    outputsOf: ({ responses }: (typeof all)[number]): string[] =>
      namesIn(responses['200']?.content?.['application/json']?.schema),
  };
}
export type Api = Awaited<ReturnType<typeof readApi>>;
