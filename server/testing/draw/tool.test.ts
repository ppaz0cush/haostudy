import { beforeEach, expect, it } from 'vitest';
import type { DrawingContent, Graph, SceneElement } from '@/domain';
import { TOOLS } from '../../ai/tools';
import { startWriter, type Writer } from '../ai-writer';
import { startProgram, type Program } from '../program';

let program: Program;
let ai: Writer;
let kafka: string;
let topic: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  // Its page is there first, and must stay as it is.
  await program.create('/concepts', { title: 'Other', document: { markdown: 'Một trang khác' } });
  kafka = await program.create('/concepts', { title: 'Kafka' });
  topic = await program.create('/concepts', { title: 'Topic' });
});

interface Answer {
  id: string;
  url: string;
  things: { id: string; words?: string }[];
}
const draw = (input: object) => ai.use<Answer>('draw', input);
const sceneOf = async <T>(id: string): Promise<T> =>
  (await program.ask<DrawingContent>('GET', `/drawings/${id}/content`)).scene as T;
const read = async (id: string) =>
  (await ai.use<{ text: string }>('fetch', { id, job: undefined })).text;

// The other half is in tests/e2e/drawings-from-elsewhere.spec.ts: the app that was built does not know it.
it('is no part of what is published', () => {
  expect(TOOLS.map(({ name }) => name)).not.toContain('draw');
});

it('draws a knowledge graph on a page, where an arrow between two concepts is a line', async () => {
  const { id, url } = await draw({
    on: kafka,
    things: [
      { id: 'box', type: 'frame', words: 'Máy chủ 🚀' },
      { id: 'k', concept: kafka, inside: 'box' },
      { id: 't', concept: `/concepts/${topic}`, inside: 'box', note: 'Một **nhật ký**' },
      { id: 'you', words: 'Bạn', color: 'green' },
      { id: 'has', type: 'arrow', words: 'related to', from: 'k', to: 't', note: 'many' },
      { id: 'ask', type: 'arrow', words: 'hỏi', from: 'you', to: 'k' },
    ],
  });
  expect(url).toBe(`http://localhost/tech/concepts/${kafka}?drawing=${id}`);
  expect(await read(kafka)).toContain(`(drawing:${id})`);
  expect(await program.ask('GET', `/drawings/${id}`)).toMatchObject({ shownIn: { id: kafka } });
  const { nodes, arrows, frames } = await sceneOf<Graph>(id);
  expect(nodes).toMatchObject([
    { id: 'k', text: 'Kafka', link: `/concepts/${kafka}`, isNamed: true, frameId: 'box' },
    { id: 't', text: 'Topic', note: 'Một **nhật ký**', frameId: 'box' },
    { id: 'you', text: 'Bạn', color: 'green' },
  ]);
  expect(nodes[2]!.frameId).toBeUndefined();
  expect(frames).toMatchObject([{ id: 'box', title: 'Máy chủ 🚀' }]);
  expect(arrows).toMatchObject([{ id: 'ask', from: 'you', to: 'k', text: 'hỏi' }]);
  expect(await read(id)).toContain('- Kafka — Topic: related to\n  Note: many');
});

it('changes only what it is asked for, as another computer does', async () => {
  const { id } = await draw({
    on: kafka,
    things: [
      { id: 'a', words: 'Một', note: 'Giữ lại' },
      { id: 'b', words: 'Hai' },
      { id: 'c', words: 'Ba' },
      { id: 'ab', type: 'arrow', from: 'a', to: 'b' },
    ],
  });
  const before = await sceneOf<Graph>(id);
  await draw({
    on: id,
    things: [
      { id: 'a', x: 700, y: 500 },
      { id: 'd', words: 'Bốn' },
    ],
    remove: ['b'],
  });
  const { nodes, arrows } = await sceneOf<Graph>(id);
  expect(nodes.slice(0, 2)).toEqual([{ ...before.nodes[0], x: 700, y: 500 }, before.nodes[2]]);
  expect(nodes[2]).toMatchObject({ id: 'd', text: 'Bốn' });
  expect(arrows).toEqual([]);
  expect((await draw({ on: id })).things.map((one) => one.id)).toEqual(['a', 'c', 'd']);
});

it('draws a mindmap, and moves what is there', async () => {
  const { id } = await draw({
    on: kafka,
    kind: 'mindmap',
    things: [
      { id: 'parts', words: 'Các phần', color: 'purple' },
      { id: 't', concept: topic, below: 'parts' },
      { id: 'old', words: 'Cũ', note: 'Xem lại' },
      { id: 'line', type: 'arrow', words: 'vì sao?', from: 't', to: 'old' },
    ],
  });
  await draw({ on: id, things: [{ id: 't', below: 'old' }] });
  const { branches, lines } = await sceneOf<{ branches: object[]; lines: object[] }>(id);
  expect(branches).toMatchObject([
    { text: 'Kafka' },
    { id: 'parts', text: 'Các phần', tone: 'purple' },
    { id: 'old', note: 'Xem lại' },
    { id: 't', text: 'Topic', link: `/concepts/${topic}`, parent: 'old', tone: 'purple' },
  ]);
  expect(lines).toEqual([{ id: 'line', from: 't', to: 'old', text: 'vì sao?' }]);
});

it('draws in Excalidraw, and its arrows follow what moves', async () => {
  const { id } = await draw({
    on: kafka,
    kind: 'excalidraw',
    things: [
      { id: 'app', words: 'Ứng dụng', x: 0, y: 0, concept: kafka, note: 'Của tôi' },
      { id: 'db', words: 'DB', shape: 'ellipse', x: 400, y: 0, color: 'teal' },
      { id: 'sql', type: 'arrow', words: 'SQL', from: 'app', to: 'db' },
    ],
  });
  const find = async (wanted: string) =>
    (await sceneOf<{ elements: SceneElement[] }>(id)).elements.find((one) => one.id === wanted)!;
  expect(await find('app')).toMatchObject({
    link: `/concepts/${kafka}`,
    customData: { note: 'Của tôi' },
  });
  expect(await find('sql')).toMatchObject({ x: 205, y: 40, points: [[0, 0], [190, 0]] }); // prettier-ignore
  const before = await find('app');
  await draw({ on: id, things: [{ id: 'db', x: -800, words: 'Kho' }] });
  // To the left, and as Excalidraw stores that: otherwise, it would change it by only opening the drawing.
  expect(await find('sql')).toMatchObject({ x: -5, width: 590, points: [[0, 0], [-590, 0]] }); // prettier-ignore
  expect((await find('db')).version).toBeGreaterThan(1);
  expect(await find('app')).toEqual(before);
  expect(await read(id)).toContain('Kho');
});

it('says what is wrong, and draws nothing then', async () => {
  const wrong = [
    [{ id: 'a', type: 'arrow', from: 'b' }, 'The arrow "a" needs two different nodes'],
    [{ id: 'a', concept: 'cpt_gone' }, 'There is no concept "cpt_gone"'],
    [{ id: 'a', type: 'frame' }, 'The frame "a" needs x, y, width and height'],
  ] as const;
  for (const [thing, message] of wrong) {
    expect((await draw({ on: kafka, things: [thing] })).error).toContain(message);
  }
  expect(await read(kafka)).not.toContain('drawing:');
});
