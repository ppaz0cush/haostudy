import { beforeEach, expect, it } from 'vitest';
import { generateMockWorkspace } from '@/mock-data/generate';
import { connect } from '../testing-server';
import { openTab, resetBrowser } from '../testing-tabs';

beforeEach(resetBrowser);

it('an import asks for less at once when the server cannot manage it', async () => {
  const { createConnection, createServerGateway } = await openTab();
  const { ServerFailureError } = await import('../gateway/types');
  const failed: number[] = [];
  const connection = connect((options) => {
    const { send, ...others } = createConnection(options);
    return {
      ...others,
      send: (method, path, body) => {
        const { records } = (body ?? {}) as { records?: object[] };
        if (!records || records.length <= 60) return send(method, path, body);
        failed.push(records.length);
        return Promise.reject(new ServerFailureError('Worker exceeded resource limits'));
      },
    };
  });
  const snapshot = generateMockWorkspace();
  const gateway = createServerGateway(connection);
  await gateway.replaceAll(snapshot);
  expect(Math.max(...failed)).toBe(250);
  const { collections, documents } = await gateway.exportAll();
  expect(collections.questions).toHaveLength(snapshot.collections.questions.length);
  expect(collections.relationships).toHaveLength(snapshot.collections.relationships.length);
  expect(documents).toHaveLength(snapshot.documents.length);
});
