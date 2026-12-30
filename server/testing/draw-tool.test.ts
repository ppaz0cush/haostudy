import { beforeEach, expect, it } from 'vitest';
import { TOOLS } from '../ai/tools';
import { startWriter, type Writer } from './ai-writer';
import { startProgram, type Program } from './program';

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const draw = (input: object) => ai.use<{ id: string; url: string }>('draw', input);
const read = async (id: string) =>
  (await ai.use<{ text: string }>('fetch', { id, job: undefined })).text;

it('is no part of what is published', () => {
  expect(TOOLS.map(({ name }) => name)).not.toContain('draw');
});

it('makes a board that is a drawing, and replaces what is on it', async () => {
  const redis = await program.create('/concepts', { title: 'Redis' });
  const { id, url } = await draw({
    name: 'Bộ nhớ đệm',
    shapes: [
      { id: 'server', type: 'frame', words: 'Máy chủ', x: -20, y: -40, width: 540, height: 160 },
      { id: 'cache', type: 'ellipse', words: 'Cache 🚀', x: 300, y: 0, inside: 'server' },
      { id: 'app', words: 'App', inside: 'server', link: `/concepts/${redis}` },
      { id: 'get', type: 'arrow', words: 'GET', from: 'app', to: 'cache' },
    ],
  });
  expect(url).toBe(`http://localhost/main/boards/${id}`);
  const elements = (await read(id)).split('\n').flatMap((line) => {
    return line.startsWith('{') ? [JSON.parse(line) as object] : [];
  });
  expect(elements).toMatchObject([
    { kind: 'frame', words: 'Máy chủ' },
    { kind: 'ellipse', words: 'Cache 🚀', inside: 'server' },
    { kind: 'box', words: 'App', linkTo: redis, x: 0, y: 0 },
    { kind: 'arrow', words: 'GET', from: 'app', to: 'cache' },
  ]);
  await draw({ on: id, shapes: [{ id: 'new', words: 'Mới' }] });
  expect(await read(id)).toContain('Mới');
  expect(await read(id)).not.toContain('Cache');
});

it('makes a graph of concepts that exist and new ones', async () => {
  const redis = await program.create('/concepts', { title: 'Redis' });
  const { id } = await draw({
    name: 'Graph',
    type: 'graph',
    shapes: [
      { id: 'box', type: 'frame', words: 'Trong bộ nhớ', x: -20, y: -40, width: 540, height: 200 },
      { id: 'redis', link: `/concepts/${redis}`, inside: 'box' },
      { id: 'ttl', words: 'TTL' },
      { id: 'uses', type: 'arrow', words: 'uses', from: 'redis', to: 'ttl' },
    ],
  });
  const text = await read(id);
  expect(text).toContain(`Redis (${redis})`);
  expect(text).toMatch(/Trong bộ nhớ \(frm_\w+\): Redis/);
  expect(text).toContain('Redis uses TTL');
});

it('puts a drawing at the end of a text', async () => {
  await program.create('/concepts', { title: 'Something else' });
  const document = { markdown: 'Đọc trước' };
  const concept = await program.create('/concepts', { title: 'Redis', document });
  const answer = await draw({ on: concept, shapes: [{ id: 'one', words: 'Trong văn bản' }] });
  expect(answer).toMatchObject({ in: 'Redis' });
  expect(await read(concept)).toMatch(/^Đọc trước\s+!\[\]\(drawing:drw_\w+\)/);
  expect(await read(answer.id)).toContain('Trong văn bản');
});

it('says what is wrong with an arrow', async () => {
  const { error } = await draw({ name: 'X', shapes: [{ id: 'a', type: 'arrow', from: 'b' }] });
  expect(error).toContain('The arrow "a" needs shapes for `from` and `to`');
});
