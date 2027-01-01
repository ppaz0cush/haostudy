import { beforeEach, describe, expect, it } from 'vitest';
import type { MentionPage } from '@/contract';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept, drawing, text } from '../../testing/records';
import type { ElementsAnswer } from '../schema';

let program: Program;
let redis: string;
beforeEach(async () => {
  program = await startProgram();
  redis = await program.create('/concepts', { title: 'Redis 8 🚀' });
  const scene = {
    branches: [
      { id: 'center', text: 'Bộ nhớ đệm' },
      { id: 'a', parent: 'center', text: 'Redis', link: `/concepts/${redis}`, isNamed: true },
      { id: 'b', parent: 'a', text: 'Sets', isFolded: true },
      { id: 'c', parent: 'center', text: 'Later', isLoose: true },
    ],
    lines: [{ id: 'l', from: 'b', to: 'c', text: 'then' }],
  };
  const content = { format: 'mindmap', formatVersion: 1, scene, files: {}, plainText: 'Redis' };
  await program.store([drawing('drw_map', JSON.stringify(content))]);
});

describe('a mindmap', () => {
  it('says of each branch what it is below', async () => {
    const { elements } = await program.ask<ElementsAnswer>('GET', '/drawings/drw_map/elements');
    expect(elements).toEqual([
      { id: 'center', kind: 'branch', words: 'Bộ nhớ đệm' },
      { id: 'a', kind: 'branch', words: 'Redis', parent: 'center', linkTo: redis },
      { id: 'b', kind: 'branch', words: 'Sets', parent: 'a' },
      { id: 'c', kind: 'branch', words: 'Later' },
      { id: 'l', kind: 'line', words: 'then', from: 'b', to: 'c' },
    ]);
  });

  it('is told to an AI as a list, with what a concept is called now', async () => {
    const ai = await startAi();
    const { text: told } = await ai.ask('fetch', { id: 'drw_map' });
    expect(told).toContain('This is a mindmap.');
    expect(told).toContain(['- Bộ nhớ đệm', `  - Redis 8 🚀 (${redis})`, '    - Sets'].join('\n'));
    expect(told).toContain('- Sets → Later: then');
  });

  it('is found by what it leads to', async () => {
    await program.store([
      text('doc_cache', 'Before', ['drw_map']),
      concept('cpt_cache', { title: 'Cache-aside', documentId: 'doc_cache' }),
    ]);
    const { items } = await program.ask<MentionPage>('GET', `/mentions?of=${redis}`);
    expect(items.map(({ title, blockIds }) => [title, blockIds.length])).toEqual([
      ['Cache-aside', 1],
    ]);
  });
});
