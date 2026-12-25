import { generateMockWorkspace } from '@/mock-data/generate';
import { createConnection } from './server/connection';
import { createServerGateway } from './server/gateway';

/** Fills a server with the demo content, for tests in a browser (`tests/e2e/server.ts`). Returns its id. */
export const fillWithDemo = (origin: string, key: string): Promise<string> =>
  createServerGateway(
    createConnection({ origin, headers: { Authorization: `Bearer ${key}` } }),
  ).replaceAll(generateMockWorkspace());
