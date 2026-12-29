import { expect, it, vi } from 'vitest';
import { ServerFailureError } from '../gateway/types';
import type { Connection } from './connection';
import { lookUp } from './reading';

it('looks up fewer records at once when their content is too much for one answer', async () => {
  const send = vi.fn(async (_method: string, _path: string, { records }: { records: object[] }) => {
    if (records.length > 5) throw new ServerFailureError('The server has needed too long');
    return { records: records.map((record) => ({ ...record, value: null, batch: null })) };
  });
  const wanted = Array.from({ length: 30 }, (_, index) => ({
    table: 'documents' as const,
    id: `doc_${index}`,
  }));
  const found = await lookUp({ send } as unknown as Connection, 'wsp_1', wanted);
  expect(found.map(({ id }) => id)).toEqual(wanted.map(({ id }) => id));
  expect(send.mock.calls.length).toBeLessThan(20);

  send.mockRejectedValue(new ServerFailureError('Nothing works'));
  await expect(lookUp({ send } as unknown as Connection, 'wsp_1', wanted)).rejects.toThrow();
});
