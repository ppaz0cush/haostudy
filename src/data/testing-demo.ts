import { generateMockWorkspace } from '@/mock-data/generate';
import { generateStressWorkspace } from '@/mock-data/testing-stress';
import { createConnection } from './server/connection';
import { createServerGateway } from './server/gateway';

/** The demo content, or what many years of use could lead to. */
export type Dataset = 'demo' | 'stress';

export const generate = (dataset: Dataset) =>
  dataset === 'stress' ? generateStressWorkspace() : generateMockWorkspace();

/** Fills a server, for tests in a browser (`tests/e2e/server.ts`). Returns the id of the workspace. */
export const fillServer = (origin: string, cookie: string, dataset: Dataset): Promise<string> =>
  createServerGateway(
    // Only a browser may replace all data.
    createConnection({ origin, headers: { Cookie: cookie, Origin: origin } }),
  ).replaceAll(generate(dataset));
