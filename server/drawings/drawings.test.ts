import { beforeEach, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import { startProgram, type Program } from '../testing/program';
import type { DrawingAnswer } from './schema';

const T = '2026-01-02T03:04:05.678Z';
const CONTENT = `{"format":"excalidraw","formatVersion":1,"scene":{"elements":[{"x":1.50}]},"files":{},"plainText":"Client\\nCache"}`;

const drawing = (id: string, more: object = {}): RecordChange => ({
  table: 'drawings',
  id,
  value: {
    id,
    content: CONTENT,
    plainText: 'Client\nCache',
    preview: null,
    conflicts: '[]',
    createdAt: T,
    updatedAt: T,
    ...more,
  },
});

let program: Program;
let concept: string;
beforeEach(async () => {
  program = await startProgram();
  concept = await program.create('/concepts', { title: 'Cache-aside' });
  await program.store([
    drawing('drw_shown', {
      preview: { attachmentId: 'att_1', width: 640, height: 320 },
      conflicts: `[${CONTENT}]`,
    }),
    drawing('drw_nowhere', { updatedAt: '2026-01-01T00:00:00.000Z' }),
  ]);
  await program.ask('POST', `/documents/${concept}/blocks`, {
    markdown: 'Before\n\n![How it works](drawing:drw_shown)',
  });
});

it('drawings say whose text shows them and what they look like', async () => {
  const shown = {
    id: 'drw_shown',
    text: 'Client\nCache',
    shownIn: { type: 'concept', id: concept, title: 'Cache-aside' },
    picture: { fileId: 'att_1', width: 640, height: 320 },
    otherVersions: 1,
  };
  expect(await program.ask<DrawingAnswer>('GET', '/drawings/drw_shown')).toMatchObject(shown);
  expect(await program.ask('GET', '/drawings')).toMatchObject({
    items: [shown, { id: 'drw_nowhere', shownIn: null, picture: null, otherVersions: 0 }],
    total: 2,
  });
  expect(await program.ask('GET', '/drawings?offset=9')).toEqual({
    items: [],
    total: 2,
    next: null,
  });
});

it('the content is what the app has stored', async () => {
  const response = await program.send('GET', '/drawings/drw_shown/content');
  expect(await response.text()).toBe(CONTENT);
});

it('the words in a drawing are found', async () => {
  const answer = await program.ask('GET', '/search?query=client');
  expect(answer).toMatchObject({
    items: [{ id: concept, excerpt: expect.stringMatching(/Client/) }],
  });
});
