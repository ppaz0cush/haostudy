import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

const trash = (input: object = {}) => ai.ask('list_trash', input);

describe('list_trash', () => {
  it('shows what was deleted together, and everything as it was', async () => {
    const [kafka, topic] = await Promise.all(
      ['Kafka 🐘', 'Hàng đợi'].map((title) => program.create('/concepts', { title })),
    );
    const connections = { sourceId: kafka, targetId: topic, kindId: 'rlt_related' };
    const connection = await program.create('/connections', connections);
    const question = await program.create('/questions', { title: 'Why?', conceptIds: [kafka] });
    await program.ask('DELETE', `/concepts/${kafka}`);

    const { entries, total, next } = await trash();
    expect({ total, next }).toEqual({ total: 1, next: null });
    expect(entries).toEqual([
      {
        entry: expect.any(String),
        at: expect.any(String),
        by: 'key: Copilot',
        items: [{ type: 'concept', id: kafka, name: 'Kafka 🐘' }],
        itemCount: 1,
        deleted: { concept: 1, connection: 1 },
        changed: { question: 1 },
        texts: 0,
      },
    ]);

    const { records } = await trash({ entry: entries[0].entry });
    const byId = new Map(records.map((record: { id: string }) => [record.id, record]));
    expect(byId.get(kafka)).toMatchObject({ was: 'deleted', before: { title: 'Kafka 🐘' } });
    expect(byId.get(connection)).toMatchObject({ before: { kindId: 'rlt_related' } });
    expect(byId.get(question)).toMatchObject({ was: 'changed', before: { conceptIds: [kafka] } });
  });

  it('turns the pages, and says when there is nothing', async () => {
    expect(await trash()).toEqual({ entries: [], total: 0, next: null });
    expect(await trash({ withoutOwner: true })).toEqual({ withoutOwner: [], total: 0 });
    await expect(trash({ entry: 'unknown' })).rejects.toThrow();
    const names = Array.from({ length: 30 }, (_, index) => `${index} ${'đ'.repeat(300)}`);
    for (const name of names) {
      const id = await program.create('/topics', { name });
      await program.ask('DELETE', `/topics/${id}`);
    }
    const first = await trash();
    const second = await trash({ after: first.next });
    expect(second.next).toBeNull();
    const shown = [...first.entries, ...second.entries].map(({ items }) => items[0].name);
    expect(shown.map((name) => name.split(' ')[0])).toEqual(
      names.map((name) => name.split(' ')[0]).toReversed(),
    );
  });
});
