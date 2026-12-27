import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { MAX_ANSWER } from '../size';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

const blocksOf = (id: string, input: object = {}) => ai.ask('read_text', { id, ...input });

describe('read_text', () => {
  it('has every block with its id, over several answers when it is long', async () => {
    const id = await program.create('/concepts', { title: 'Long' });
    const code = '```ts\nconst tên = "👩‍👩‍👧‍👦";\n```';
    const markdown = Array.from({ length: 400 }, (_, index) => `${index} ${code}\n\n${code}`);
    await program.ask('PUT', `/documents/${id}`, { markdown: markdown.join('\n\n') });
    const all = await program.ask<{ parts: object[] }>('GET', `/documents/${id}?format=parts`);

    const parts: object[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const [sent] = (await ai.call('read_text', { id, offset })) as { text: string }[];
      expect(sent!.text.length).toBeLessThanOrEqual(MAX_ANSWER);
      const answer: { parts: object[]; next: number | null } = JSON.parse(sent!.text);
      parts.push(...answer.parts);
      offset = answer.next;
    }
    expect(parts).toEqual(all.parts);
  });

  it('cuts a block that is larger than an answer, and says where all of it is', async () => {
    const id = await program.create('/concepts', { title: 'Large' });
    await program.ask('PUT', `/documents/${id}`, { markdown: 'chữ '.repeat(20_000) });
    const { parts } = await blocksOf(id);
    expect(parts).toMatchObject([{ isCut: 'fetch has all of it' }]);
    const { blocks } = await blocksOf(id, { format: 'blocks' });
    expect(blocks).toMatchObject([{ type: 'paragraph', isTooLarge: expect.any(String) }]);
  });

  it('tells nothing written from nothing there', async () => {
    const id = await program.create('/concepts', { title: 'Empty' });
    expect(await blocksOf(id)).toMatchObject({ parts: [], total: 0, next: null });
    await expect(blocksOf('cpt_unknown')).rejects.toThrow(/cpt_unknown/);
    const topic = await program.create('/topics', { name: 'Caching' });
    await expect(blocksOf(topic)).rejects.toThrow('A topic has no text with blocks');
  });
});
