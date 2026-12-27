import { beforeEach, expect, it } from 'vitest';
import type { DrawingAnswer, ElementsAnswer } from '../../drawings/schema';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Saved {
  id: string;
  version: string;
  elements: number;
  url?: string;
}

let program: Program;
let ai: Writer;
let concept: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  concept = await program.create('/concepts', { title: 'Consumer group' });
});

const save = (drawing: object) => ai.use<Saved>('save_drawing', drawing);
const TOPIC = [
  { id: 'topic', kind: 'frame', words: 'Topic "đơn hàng"' },
  { id: 'p0', kind: 'box', words: 'Partition 0', inside: 'topic' },
  { id: 'a', kind: 'box', words: 'Consumer A' },
  { id: 'reads', kind: 'arrow', from: 'p0', to: 'a', words: 'đọc 📖' },
];

it('draws something in a text, and changes it later', async () => {
  const drawn = await save({ into: concept, caption: 'Ai đọc gì', elements: TOPIC });
  expect(drawn).toMatchObject({ elements: 4, url: `http://localhost/concepts/${concept}` });
  expect(await ai.steps()).toBe(1);

  const { id, version } = drawn;
  const elements = [{ id: 'p1', kind: 'box', words: 'Partition 1', inside: 'topic' }];
  expect(await save({ id, version, elements, removeIds: ['reads'] })).toMatchObject({
    id,
    elements: 4,
  });
  expect(await save({ id, version, elements: [{ id: 'a', words: 'B' }] })).toMatchObject({
    error: expect.stringContaining('changed since you have read it'),
  });
  const read = await program.ask<ElementsAnswer>('GET', `/drawings/${id}/elements`);
  expect(read.elements.map((element) => element.id)).toEqual(['p0', 'a', 'topic', 'p1']);
  expect(await program.ask<DrawingAnswer>('GET', `/drawings/${id}`)).toMatchObject({
    shownIn: { id: concept },
  });
});

it('says what is wrong in words that name the fields of the tool', async () => {
  const { id, version } = await save({ into: concept, elements: TOPIC });
  const refused: [object, string][] = [
    [{ elements: TOPIC }, 'into: '],
    [{ into: concept }, 'elements: '],
    [{ id, into: concept }, 'into: only for a new one'],
    [{ into: concept, elements: TOPIC, arrange: true }, 'arrange: only for one that exists'],
    [{ id, elements: [{ id: 'p0', words: 'B' }] }, 'elements can overwrite'],
    [{ id, removeIds: ['reads'] }, 'removeIds can overwrite'],
    [{ id, version, elements: [{ id: 'new' }] }, 'elements: "new" does not exist yet'],
    [{ id, version, removeIds: ['p0'] }, 'removeIds: "p0" is still connected by "reads"'],
  ];
  for (const [drawing, error] of refused) {
    expect((await save(drawing)).error, error).toContain(error);
  }
  expect(await ai.steps()).toBe(1);
});
