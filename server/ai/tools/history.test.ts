import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

const history = (id: string, input: object = {}) => ai.ask('get_history', { id, ...input });

describe('get_history', () => {
  it('says what was different, before and after, and by whom', async () => {
    const id = await program.create('/concepts', { title: 'Bộ đệm' });
    await program.ask('PATCH', `/concepts/${id}`, { title: 'Bộ nhớ đệm 🚀' });
    await program.ask('PATCH', `/concepts/${id}`, { type: 'wiki', priority: 'high' });
    expect(await history(`/concepts/${id}`)).toMatchObject({
      id,
      type: 'concept',
      isDeleted: false,
      name: 'Bộ nhớ đệm 🚀',
      changes: [
        {
          by: 'key: Copilot',
          kind: 'changed',
          before: { typeId: 'cho_idea', priority: 'medium' },
          after: { typeId: 'cho_wiki', priority: 'high' },
        },
        { before: { title: 'Bộ đệm' }, after: { title: 'Bộ nhớ đệm 🚀' } },
      ],
      next: null,
    });
  });

  it('goes on with earlier changes without a gap', async () => {
    const id = await program.create('/concepts', { title: 'T0' });
    for (let index = 1; index <= 120; index += 1) {
      await program.ask('PATCH', `/concepts/${id}`, {
        title: `T${index} ${'"mô tả" '.repeat(100)}`,
      });
    }
    const titles: unknown[] = [];
    let before: number | undefined;
    do {
      const { changes, next } = await history(id, { before });
      for (const change of changes)
        titles.push([change.before.title, change.after.title].map((title) => title.split(' ')[0]));
      before = next ?? undefined;
    } while (before !== undefined);
    expect(titles).toEqual(
      Array.from({ length: 120 }, (_, index) => [`T${119 - index}`, `T${120 - index}`]),
    );
  });

  it('reads earlier versions of a text, also of something deleted', async () => {
    const id = await program.create('/concepts', { title: 'Kafka' });
    const first = 'Đầu tiên 🐘 '.repeat(200).trim();
    const text = `/documents/${id}`;
    const { version } = await program.ask<{ version: string }>('PUT', text, { markdown: first });
    await program.ask('PUT', text, { markdown: 'Second' }, { 'If-Match': `"${version}"` });
    const { versions } = await history(id);
    expect(versions).toMatchObject({ current: { writtenBy: 'key: Copilot' }, earlier: [{}] });
    const { revision } = versions.earlier[0];
    expect(await history(id, { revision })).toMatchObject({ text: `${first}\n`, next: null });
    await expect(history(id, { revision: 999_999 })).rejects.toThrow();

    await program.ask('DELETE', `/concepts/${id}`);
    const deleted = await history(id);
    expect(deleted).toMatchObject({
      isDeleted: true,
      name: 'Kafka',
      changes: [{ kind: 'deleted', before: { title: 'Kafka' } }],
    });
    const last = deleted.versions.current.revision;
    expect(await history(id, { revision: last })).toMatchObject({ text: 'Second\n' });
    await expect(history('cpt_unknown')).rejects.toThrow('knows nothing with the id "cpt_unknown"');
  });
});
