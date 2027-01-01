import { expect, it } from 'vitest';
import { sceneOf } from '../../testing/scene';
import { describeElements } from './describe';

/** As a user draws it: with things that have no field of their own. */
const BY_HAND = sceneOf([
  { id: 'pen', x: 3.25, y: -40, width: 0, height: 0, own: { type: 'freedraw', pressures: [0.5] } },
  {
    id: 'box',
    words: 'Client',
    x: 10.5,
    y: 20,
    colors: ['#123456', 'transparent'],
    own: { groupIds: ['g1'], angle: Math.PI / 6 },
  },
  { id: 'photo', x: 400, width: 50, height: 50, own: { type: 'image', fileId: 'f1' } },
  {
    id: 'arrow',
    type: 'arrow',
    from: 'box',
    to: 'photo',
    own: {
      strokeStyle: 'dashed',
      points: [
        [0, 0],
        [90, 30],
        [180, -20],
      ],
    },
  },
  {
    id: 'loose',
    type: 'arrow',
    x: 7,
    y: 8,
    width: 90,
    height: -30,
    own: { endArrowhead: null, opacity: 40 },
  },
  { id: 'site', link: 'https://redis.io/docs', y: 200, own: { locked: true } },
]);

it('the elements of a drawing say what they are, what they connect and where they lead', () => {
  const content = sceneOf([
    { id: 'topic', type: 'frame', words: 'Topic "đơn hàng"', width: 400, height: 300 },
    { id: 'p0', words: 'Partition 0 🚀', inside: 'topic', colors: ['#1971c2', '#a5d8ff'] },
    { id: 'why', type: 'ellipse', words: 'Vì sao?', x: 500, link: '/concepts/cpt_why' },
    { id: 'note', type: 'text', words: 'nothing behind it', x: 5, y: 6 },
    { id: 'reads', type: 'arrow', from: 'p0', to: 'why', words: 'đọc 📖' },
  ]);
  const size = { width: 200, height: 80 };
  expect(describeElements(content)).toEqual([
    { id: 'topic', kind: 'frame', words: 'Topic "đơn hàng"', x: 0, y: 0, width: 400, height: 300 },
    { id: 'p0', kind: 'box', words: 'Partition 0 🚀', inside: 'topic', color: 'blue', x: 0, y: 0, ...size }, // prettier-ignore
    { id: 'why', kind: 'ellipse', words: 'Vì sao?', linkTo: 'cpt_why', x: 500, y: 0, ...size },
    { id: 'note', kind: 'text', words: 'nothing behind it', x: 5, y: 6, width: 204, height: 27 },
    { id: 'reads', kind: 'arrow', words: 'đọc 📖', from: 'p0', to: 'why' },
  ]);
});

it('and name everything that has no field', () => {
  expect(describeElements(BY_HAND)).toEqual([
    { id: 'pen', kind: 'freehand', x: 3, y: -40, width: 0, height: 0 },
    {
      id: 'box',
      kind: 'box',
      words: 'Client',
      x: 11,
      y: 20,
      width: 200,
      height: 80,
      more: ['color #123456, filled with transparent', 'turned by 30 degrees', 'group g1'],
    },
    { id: 'photo', kind: 'image', x: 400, y: 0, width: 50, height: 50 },
    { id: 'arrow', kind: 'arrow', from: 'box', to: 'photo', more: ['dashed', '3 points'] },
    { id: 'loose', kind: 'line', x: 7, y: 8, width: 90, height: -30, more: ['40 % opaque'] },
    {
      id: 'site',
      kind: 'box',
      x: 0,
      y: 200,
      width: 200,
      height: 80,
      more: ['link to https://redis.io/docs', 'locked by the user'],
    },
  ]);
});

it('a drawing without anything in it has no elements', () => {
  const content = { format: 'excalidraw', formatVersion: 1, files: {}, plainText: '' };
  expect(describeElements({ ...content, scene: null })).toEqual([]);
});
