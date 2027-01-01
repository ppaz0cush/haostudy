import type { WorkspaceSnapshot } from '@/contract';
import { generateExample } from '@/mock-data/example/generate-example';
import { createConnection } from './server/connection';
import { createServerGateway } from './server/gateway';

/** The example content, or what many years of use could lead to. */
export type Dataset = 'demo' | 'stress';

/** So often, the concepts of the example are there, each time with pages, drawings, lines and results of their own. */
const COPIES = 30;
const OWN_ID = /\b(?:cpt|doc|rel|drw|res)_[\w-]+/g;

export function manyTimes(example: WorkspaceSnapshot, times = COPIES): WorkspaceSnapshot {
  const { concepts, relationships, practiceResults } = example.collections;
  const own = {
    concepts,
    relationships,
    practiceResults,
    documents: example.documents,
    drawings: example.drawings,
  };
  const written = JSON.stringify(own);
  const copies = Array.from(
    { length: times },
    (_, number) => JSON.parse(written.replace(OWN_ID, `$&-x${number}`)) as typeof own,
  );
  return {
    ...example,
    collections: {
      ...example.collections,
      concepts: [...concepts, ...copies.flatMap((copy) => copy.concepts)],
      relationships: [...relationships, ...copies.flatMap((copy) => copy.relationships)],
      practiceResults: [...practiceResults, ...copies.flatMap((copy) => copy.practiceResults)],
    },
    documents: [...example.documents, ...copies.flatMap((copy) => copy.documents)],
    drawings: [...example.drawings, ...copies.flatMap((copy) => copy.drawings)],
  };
}

export const generate = (dataset: Dataset): WorkspaceSnapshot => {
  const example = generateExample('tech');
  return dataset === 'stress' ? manyTimes(example) : example;
};

/** Fills a server, for tests in a browser (`tests/e2e/server.ts`). Returns the id of the workspace. */
export const fillServer = (origin: string, cookie: string, dataset: Dataset): Promise<string> =>
  createServerGateway(
    // Only a browser may replace all data.
    createConnection({ origin, headers: { Cookie: cookie, Origin: origin } }),
  ).replaceAll(generate(dataset));
