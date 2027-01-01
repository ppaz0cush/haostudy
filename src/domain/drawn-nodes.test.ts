import { expect, it } from 'vitest';
import { sceneOf } from '../../server/testing/scene';
import {
  arrowsIn,
  changeElements,
  conceptOfLink,
  EMPTY_DRAWING,
  EMPTY_GRAPH,
  EMPTY_MINDMAP,
  nodesIn,
  noteOfElement,
  readElements,
  withNote,
  wordsOnScene,
  type DrawingContent,
} from '.';

const BOX = { x: 0, y: 0, width: 100, height: 40, shape: 'rounded' };
const scenes: Record<string, DrawingContent> = {
  graph: {
    ...EMPTY_GRAPH,
    scene: {
      nodes: [
        { ...BOX, id: 'a', text: 'Vì sao nhanh? ⚡', note: 'RAM' },
        { ...BOX, id: 'b', text: 'Redis', link: '/questions/qst_redis', isNamed: true },
        { ...BOX, id: 'nothing', text: '' },
      ],
      arrows: [
        { id: '1', from: 'a', to: 'b', text: 'vì', note: 'Chưa rõ' },
        { id: '2', from: 'b', to: 'a', text: '' },
      ],
    },
  },
  mindmap: {
    ...EMPTY_MINDMAP,
    scene: {
      branches: [
        { id: 'nothing', text: '' },
        { id: 'a', text: 'Vì sao nhanh? ⚡', note: 'RAM', parent: 'nothing' },
        {
          id: 'b',
          text: 'Redis',
          link: '/tech/concepts/qst_redis#top',
          parent: 'a',
          isFolded: true,
        },
      ],
      lines: [{ id: '1', from: 'a', to: 'b', text: 'vì', note: 'Chưa rõ' }],
    },
  },
  excalidraw: sceneOf([
    { id: 'a', words: 'Vì sao nhanh? ⚡', own: { customData: { note: 'RAM' } } },
    { id: 'b', type: 'ellipse', words: 'Redis', link: '/concepts/qst_redis' },
    { id: 'nothing' },
    { id: '1', type: 'arrow', from: 'a', to: 'b', words: 'vì', own: { customData: { note: 'Chưa rõ' } } }, // prettier-ignore
    { id: '2', type: 'arrow', from: 'b', to: 'a' },
  ]),
};

it.each(Object.entries(scenes))('a %s says what is on it in the same way', (_, content) => {
  expect(nodesIn(content)).toEqual([
    { id: 'a', text: 'Vì sao nhanh? ⚡', note: 'RAM', conceptId: null },
    { id: 'b', text: 'Redis', note: '', conceptId: 'qst_redis' },
  ]);
  expect(arrowsIn(content)).toEqual([{ id: '1', text: 'vì', note: 'Chưa rõ' }]);
});

it('there is nothing on an empty drawing, and on one of a kind that is not known', () => {
  for (const content of [EMPTY_GRAPH, EMPTY_MINDMAP, EMPTY_DRAWING]) {
    expect(nodesIn(content)).toEqual([]);
  }
  expect(nodesIn({ format: 'later', scene: { nodes: [{ id: 'a' }] } })).toEqual([]);
});

it('in Excalidraw, whatever leads to a concept is found, also an arrow and words without their box', () => {
  const content = sceneOf([
    { id: 'box', words: 'Cache' },
    { id: 'arrow', type: 'arrow', link: '/boards/brd_1' },
    { id: 'site', link: 'https://redis.io' },
  ]);
  expect(nodesIn(content).map(({ id, conceptId }) => [id, conceptId])).toEqual([
    ['box', null],
    ['arrow', 'brd_1'],
  ]);
  const withoutBox = changeElements(content.scene, (one) => (one.id === 'box' ? null : one));
  expect(nodesIn({ ...content, scene: withoutBox })).toMatchObject([
    { id: 'box-words', text: 'Cache' },
    { id: 'arrow' },
  ]);
});

it('a note of Excalidraw changes nothing else of the element, and leaves nothing when it goes', () => {
  const { scene } = sceneOf([{ id: 'a', words: 'Cache', own: { customData: { by: 'plugin' } } }]);
  const noted = changeElements(scene, (one) => (one.id === 'a' ? withNote(one, 'RAM') : one));
  const a = readElements(noted).get('a')!;
  expect([noteOfElement(a), a.customData]).toEqual(['RAM', { by: 'plugin', note: 'RAM' }]);
  expect(wordsOnScene(readElements(noted))).toBe('Cache\nRAM');
  expect(changeElements(noted, (one) => withNote(one, ' '))).toEqual(scene);
  expect('customData' in withNote({ customData: { note: 'RAM' } }, '')).toBe(false);
});

it.each([
  ['/concepts/cpt_1', 'cpt_1'],
  ['/questions/qst_1', 'qst_1'],
  ['/boards/brd_1?peek=concept:cpt_2', 'brd_1'],
  ['https://study.example/main/templates/tpl_1#block', 'tpl_1'],
  ['/life/concepts/tpl_1', 'tpl_1'],
  ['/topics/top_1', null],
  ['/concepts/', null],
  ['https://redis.io/docs/concepts/cpt_1', null],
])('%s means the concept %s in Tech and Life', (href, expected) => {
  expect(conceptOfLink(href)).toBe(expected);
});
