import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept, connection } from '../../testing/records';
import { MAX_ANSWER } from '../size';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

describe('get_graph', () => {
  it('says how things around a concept are connected', async () => {
    const [cache, redis, slots] = await Promise.all(
      ['Cache-aside', 'Redis', 'Hash slots'].map((title) => program.create('/concepts', { title })),
    );
    const names = { name: 'uses', inverseName: 'used by', directed: true };
    const kindId = await program.create('/connection-kinds', names);
    await program.create('/connections', { sourceId: cache, targetId: redis, kindId });
    await program.create('/connections', { sourceId: redis, targetId: slots, kindId });
    const near = await ai.ask('get_graph', { of: `/explore/${cache}`, depth: 1 });
    expect(near.connections.map(({ reads }: { reads: string }) => reads)).toEqual([
      'Cache-aside uses Redis',
    ]);
    const far = await ai.ask('get_graph', { of: cache, depth: 2 });
    expect(far.concepts.map(({ id }: { id: string }) => id)).toEqual([cache, redis, slots]);
    await expect(ai.ask('get_graph', { of: 'cpt_unknown' })).rejects.toThrow();
  });

  it('keeps what is nearest when there is no room for all', async () => {
    const createdAt = '2026-01-02T03:04:05.678Z';
    const stamps = { createdAt, updatedAt: createdAt };
    const center = await program.create('/concepts', { title: 'Center' });
    const ids = Array.from({ length: 180 }, (_, index) => `cpt_${index}`);
    await program.store(
      ids.map((id) => {
        const change = concept(id);
        const words = { title: `${id} ${'tiêu đề '.repeat(8)}`, description: 'mô tả '.repeat(60) };
        return { ...change, value: { ...change.value, ...words, ...stamps } } as typeof change;
      }),
    );
    await program.store(
      ids.map((id, index) =>
        connection(`rel_${index}`, index < 90 ? center : `cpt_${index - 90}`, id, 'rlt_related'),
      ),
    );
    const [sent] = (await ai.call('get_graph', { of: center, depth: 2, limit: 200 })) as {
      text: string;
    }[];
    expect(sent!.text.length).toBeLessThanOrEqual(MAX_ANSWER);
    const { concepts, connections, total } = JSON.parse(sent!.text);
    expect(total).toBe(181);
    expect(concepts.length).toBeGreaterThan(60);
    expect(concepts.length).toBeLessThan(181);
    // All but the one in the middle are connected with one that is nearer.
    expect(connections).toHaveLength(concepts.length - 1);
  });
});
