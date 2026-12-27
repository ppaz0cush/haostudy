import { describe, expect, it } from 'vitest';
import type { DrawingContent } from '@/domain';
import type { ElementInput, SceneChange } from '../schema';
import { changeContent } from './change';
import { describeElements } from './describe';
import { newElement } from './elements';
import { EMPTY_DRAWING, middleOf, type Area, type Element } from './scene';
import { NUNITO, widthOf } from './words';

const elementsOf = (content: DrawingContent) =>
  (content.scene as unknown as { elements: Element[] } | null)?.elements ?? [];
const draw = (elements: ElementInput[], more: SceneChange = {}) =>
  changeContent(EMPTY_DRAWING, { elements, ...more });
const byId = (content: DrawingContent, id: string) =>
  elementsOf(content).find((element) => element.id === id)!;
const wordsOf = (content: DrawingContent, id: string) =>
  elementsOf(content).find(({ containerId }) => containerId === id)!;

const contains = (outer: Area, inner: Area) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;
const overlaps = (one: Area, other: Area) =>
  one.x < other.x + other.width &&
  other.x < one.x + one.width &&
  one.y < other.y + other.height &&
  other.y < one.y + one.height;
/** Where an arrow begins and ends. */
const endsOf = ({ x, y, points }: Element) =>
  [points![0]!, points!.at(-1)!].map(([right, down]) => ({
    x: x + right,
    y: y + down,
    width: 0,
    height: 0,
  }));
const wider = ({ x, y, width, height }: Area, by: number): Area => ({
  x: x - by,
  y: y - by,
  width: width + 2 * by,
  height: height + 2 * by,
});

const CACHE: ElementInput[] = [
  { id: 'app', kind: 'box', words: 'Dịch vụ đọc dữ liệu 🚀', color: 'blue' },
  { id: 'cache', kind: 'box', words: 'Redis' },
  { id: 'db', kind: 'ellipse', words: 'SELECT * FROM users\nWHERE id = 42' },
  { id: 'get', kind: 'arrow', from: 'app', to: 'cache', words: '1. get' },
  { id: 'miss', kind: 'arrow', from: 'cache', to: 'app', words: '2. không có' },
  { id: 'read', kind: 'arrow', from: 'app', to: 'db', words: '3. đọc' },
];

/** As a user draws it: at places of his own, with things that programs cannot make. */
const byHand = (): DrawingContent => {
  const box = { x: 10.5, y: 20, width: 200, height: 80, strokeColor: '#123456' };
  const label = { x: 80, y: 46.5, width: 61, height: 27, text: 'Client', originalText: 'Client' };
  const inside = { containerId: 'box', textAlign: 'center', verticalAlign: 'middle' };
  const photo = { x: 400, y: 0, width: 50, height: 50, fileId: 'f1' };
  const ends = { startBinding: { elementId: 'box', focus: 0.1, gap: 5 }, endBinding: { elementId: 'photo', focus: 0, gap: 4 } }; // prettier-ignore
  const arrow = { id: 'arrow', type: 'arrow' } as const;
  const elements = [
    { ...newElement('pen', 'freedraw', { x: 3.25, y: -40 }), pressures: [0.5], points: [[0, 0], [1.125, 9]] }, // prettier-ignore
    newElement('box', 'rectangle', { ...box, groupIds: ['g1'], boundElements: [{ id: 'label', type: 'text' }, arrow] }), // prettier-ignore
    newElement('label', 'text', { ...label, ...inside }),
    { ...newElement('photo', 'image', { ...photo, boundElements: [arrow] }), crop: null },
    newElement('arrow', 'arrow', {
      ...ends,
      x: 215.5,
      y: 58,
      width: 180,
      height: 50,
      strokeStyle: 'dashed',
      points: [
        [0, 0],
        [90, 30],
        [180, -20],
      ],
    }),
  ];
  const scene = { type: 'excalidraw', version: 2, source: 'x', elements, appState: { a: 1 } };
  return {
    format: 'excalidraw',
    formatVersion: 2,
    scene: JSON.parse(JSON.stringify(scene)) as DrawingContent['scene'],
    files: { f1: 'att_1' },
    plainText: 'Client',
  };
};

describe('a new drawing', () => {
  it('holds together: words in their shapes, and arrows at what they connect', () => {
    const drawing = draw(CACHE);
    for (const id of ['app', 'cache', 'db']) {
      const words = wordsOf(drawing, id);
      expect(byId(drawing, id).boundElements).toContainEqual({ id: words.id, type: 'text' });
      expect(contains(byId(drawing, id), words), id).toBe(true);
    }
    for (const { id, from, to } of CACHE.slice(3)) {
      const arrow = byId(drawing, id);
      expect([arrow.startBinding?.elementId, arrow.endBinding?.elementId]).toEqual([from, to]);
      endsOf(arrow).forEach((end, index) => {
        const shape = byId(drawing, [from!, to!][index]!);
        expect(shape.boundElements).toContainEqual({ id, type: 'arrow' });
        expect(contains(shape, end), id).toBe(false);
        expect(contains(wider(shape, 5.01), end), id).toBe(true);
      });
      expect(middleOf(wordsOf(drawing, id))[0]).toBeCloseTo(
        (endsOf(arrow)[0]!.x + endsOf(arrow)[1]!.x) / 2,
      );
    }
    expect(drawing.plainText).toContain(
      'Dịch vụ đọc dữ liệu 🚀\nRedis\nSELECT * FROM users\nWHERE',
    );
  });

  it.each(['down', 'right'] as const)('covers nothing when it leads %s', (direction) => {
    const drawing = draw(CACHE, { direction });
    const areas = [
      ...['app', 'cache', 'db'].map((id) => byId(drawing, id)),
      ...['get', 'miss', 'read'].map((id) => wordsOf(drawing, id)),
    ];
    areas.forEach((area, index) => {
      for (const other of areas.slice(index + 1)) {
        expect(overlaps(area, other), `${area.id}, ${other.id}`).toBe(false);
      }
    });
    const [app, cache] = [byId(drawing, 'app'), byId(drawing, 'cache')];
    expect(direction === 'down' ? cache.y > app.y + app.height : cache.x > app.x + app.width).toBe(
      true,
    );
  });

  it('puts a frame around everything in it, and leaves other things outside', () => {
    const drawing = draw([
      { id: 'topic', kind: 'frame', words: 'Topic "đơn hàng"' },
      { id: 'p0', kind: 'box', words: 'Partition 0', inside: 'topic' },
      { id: 'p1', kind: 'box', words: 'Partition 1', inside: 'topic' },
      { id: 'c', kind: 'box', words: 'Consumer' },
      { id: 'reads', kind: 'arrow', from: 'p0', to: 'c' },
      { id: 'inner', kind: 'line', from: 'p0', to: 'p1' },
    ]);
    const frame = byId(drawing, 'topic');
    expect(contains(frame, byId(drawing, 'p0')) && contains(frame, byId(drawing, 'p1'))).toBe(true);
    expect(overlaps(frame, byId(drawing, 'c'))).toBe(false);
    expect(wordsOf(drawing, 'p0').frameId).toBe('topic');
    expect([byId(drawing, 'inner').frameId, byId(drawing, 'reads').frameId]).toEqual([
      'topic',
      null,
    ]);
    // The drawing program cuts off what is in a frame but comes after it.
    const order = elementsOf(drawing).map(({ id }) => id);
    expect(order.indexOf('topic')).toBeGreaterThan(order.indexOf('p1'));
  });

  it('has room for all words, also for long ones and those that never end', () => {
    // As wide as a browser shows them, for a font size of 1.
    const measured = {
      'Người dùng gửi yêu cầu đến máy chủ': 16.59,
      'consumer_group.protocol.type': 13.65,
      'INSERT INTO t VALUES (1)': 12.28,
    };
    for (const [words, width] of Object.entries(measured)) {
      const guess = widthOf(words, { size: 100, family: NUNITO, lineHeight: 1 }) / 100;
      expect(guess).toBeGreaterThanOrEqual(width);
      expect(guess).toBeLessThan(width * 1.15);
    }
    for (const kind of ['box', 'ellipse', 'diamond'] as const) {
      for (const words of ['ữ'.repeat(300), 'từ '.repeat(300), '🎉'.repeat(90), 'a\n'.repeat(40)]) {
        const drawing = draw([{ id: 'a', kind, words }]);
        expect(contains(byId(drawing, 'a'), wordsOf(drawing, 'a'))).toBe(true);
        expect(wordsOf(drawing, 'a').originalText).toBe(words.trim());
      }
    }
  });

  it('keeps the places that are given', () => {
    const drawing = draw([
      { id: 'a', kind: 'box', x: 500, y: 40, width: 300, height: 90 },
      { id: 'b', kind: 'text', words: 'Bên cạnh', x: 0, y: 40 },
      { id: 'c', kind: 'arrow', x: 10, y: 200, width: 100, height: -50 },
    ]);
    expect(byId(drawing, 'a')).toMatchObject({ x: 500, y: 40, width: 300, height: 90 });
    expect(byId(drawing, 'b')).toMatchObject({ x: 0, y: 40, text: 'Bên cạnh' });
    expect(endsOf(byId(drawing, 'c'))).toMatchObject([
      { x: 10, y: 200 },
      { x: 110, y: 150 },
    ]);
  });
});

describe('a change', () => {
  const change = (content: DrawingContent, sent: SceneChange) => {
    const after = changeContent(content, sent);
    const before = new Map(
      elementsOf(content).map((element) => [element.id, JSON.stringify(element)]),
    );
    const changed = elementsOf(after).filter(
      (element) => before.get(element.id) !== JSON.stringify(element),
    );
    return { after, changed: changed.map(({ id }) => id) };
  };

  it('touches nothing else in what the user has drawn', () => {
    const { after, changed } = change(byHand(), {
      elements: [{ id: 'box', words: 'Người dùng' }],
    });
    expect(changed).toEqual(['label']);
    expect(byId(after, 'label')).toMatchObject({ text: 'Người dùng', originalText: 'Người dùng' });
    expect({ ...after, scene: null, plainText: '' }).toEqual({ ...byHand(), scene: null, plainText: '' }); // prettier-ignore
    expect({ ...(after.scene as object), elements: [] }).toEqual({ ...(byHand().scene as object), elements: [] }); // prettier-ignore
  });

  it('takes words and arrows along when something moves', () => {
    const { after, changed } = change(byHand(), { elements: [{ id: 'box', x: 10.5, y: 220 }] });
    expect(changed).toEqual(['box', 'label', 'arrow']);
    expect(byId(after, 'label')).toMatchObject({ y: 246.5 });
    const [start, end] = endsOf(byId(after, 'arrow'));
    expect(contains(wider(byId(after, 'box'), 5.01), start!)).toBe(true);
    // The other end and the bend stay where he has put them.
    expect([end!.x, end!.y]).toEqual([395.5, 38]);
    const { x, y, points } = byId(after, 'arrow');
    expect([x + points![1]![0], y + points![1]![1]]).toEqual([305.5, 88]);
  });

  it('puts something new beside what the user has placed, and moves nothing', () => {
    const { after, changed } = change(byHand(), {
      elements: [
        { id: 'new', kind: 'box', words: 'Mới' },
        { id: 'to-new', kind: 'arrow', from: 'box', to: 'new' },
      ],
    });
    // The box only remembers the arrow.
    expect(changed).toEqual(['box', 'new', expect.stringMatching('new-'), 'to-new']);
    expect(byId(after, 'box')).toMatchObject({ x: 10.5, y: 20, width: 200, height: 80 });
    for (const id of ['pen', 'box', 'photo']) {
      expect(overlaps(byId(after, id), byId(after, 'new')), id).toBe(false);
    }
  });

  it('arranges everything again as long as the user has moved nothing', () => {
    const partition = (n: number): ElementInput[] => [
      { id: `p${n}`, kind: 'box', words: `Partition ${n}`, inside: 'topic' },
      { id: `reads${n}`, kind: 'arrow', from: `p${n}`, to: 'consumer' },
      { id: `next${n}`, kind: 'line', from: 'p0', to: `p${n}` },
    ];
    const topic: ElementInput[] = [
      { id: 'topic', kind: 'frame', words: 'Topic' },
      { id: 'consumer', kind: 'box', words: 'Consumer' },
      ...partition(0).slice(0, 2),
      ...partition(1),
    ];
    const read = (content: DrawingContent) =>
      elementsOf(content)
        .map(({ type, originalText, name, x, y, points }) =>
          JSON.stringify([type, originalText ?? name, x, y, points]),
        ) // prettier-ignore
        .toSorted();
    expect(read(changeContent(draw(topic), { elements: partition(2) }))).toEqual(
      read(draw([...topic, ...partition(2)])),
    );
    expect(
      read(
        changeContent(draw([...topic, ...partition(2)]), { removeIds: ['p2', 'reads2', 'next2'] }),
      ),
    ).toEqual(
      // prettier-ignore
      read(draw(topic)),
    );
  });

  it('moves nothing that the user has placed', () => {
    const more: ElementInput[] = [
      { id: 'queue', kind: 'box', words: 'Queue' },
      { id: 'to-queue', kind: 'arrow', from: 'app', to: 'queue' },
    ];
    const moved = changeContent(draw(CACHE), { elements: [{ id: 'db', x: 900, y: 300 }] });
    const beside = changeContent(moved, { elements: more });
    expect(byId(beside, 'db')).toMatchObject({ x: 900, y: 300 });
    expect(byId(beside, 'cache').x).toBe(byId(moved, 'cache').x);
  });

  it('removes a shape with its words, and what is in a frame stays', () => {
    const after = changeContent(byHand(), { removeIds: ['box', 'arrow'] });
    expect(elementsOf(after).map(({ id }) => id)).toEqual(['pen', 'photo']);
    expect(byId(after, 'photo').boundElements).toEqual([]);
    const framed = draw([
      { id: 'f', kind: 'frame' },
      { id: 'a', kind: 'box', inside: 'f' },
    ]);
    const without = changeContent(framed, { removeIds: ['f'] });
    expect(elementsOf(without)).toMatchObject([{ id: 'a', frameId: null }]);
    expect(changeContent(byHand(), { removeIds: ['photo', 'arrow'] }).files).toEqual({});
    expect(changeContent(framed, { removeIds: ['a', 'f'] }).scene).toBeNull();
  });

  it('that changes nothing leaves everything as it is', () => {
    const drawing = byHand();
    const elements = describeElements(drawing) as ElementInput[];
    expect(changeContent(drawing, { elements })).toBe(drawing);
  });

  it.each<[string, SceneChange]>([
    [
      'is there twice',
      {
        elements: [
          { id: 'box', words: 'a' },
          { id: 'box', words: 'b' },
        ],
      },
    ],
    ['needs a `kind`', { elements: [{ id: 'nowhere', words: 'x' }] }],
    ['only letters', { elements: [{ id: 'a b"', kind: 'box' }] }],
    ['is the text of "box"', { elements: [{ id: 'label', words: 'x' }] }],
    ['which does not exist', { elements: [{ id: 'a', kind: 'arrow', from: 'box', to: 'b' }] }],
    ['back to where it starts', { elements: [{ id: 'arrow', to: 'box' }] }],
    ['needs `from` and `to`', { elements: [{ id: 'a', kind: 'arrow', from: 'box' }] }],
    ['which only arrows', { elements: [{ id: 'box', from: 'photo' }] }],
    ['not a frame', { elements: [{ id: 'a', kind: 'box', inside: 'box' }] }],
    ['is a text, so', { elements: [{ id: 'a', kind: 'text', words: ' ' }] }],
    ['only move or remove', { elements: [{ id: 'pen', words: 'x' }] }],
    ['still connected by "arrow"', { removeIds: ['photo'] }],
    ['does not exist', { removeIds: ['nowhere'] }],
    ['nothing that is drawn freely', { arrange: true }],
  ])('is refused as a whole with a reason: %s', (reason, sent) => {
    expect(() => changeContent(byHand(), sent)).toThrow(reason);
  });
});

describe('the elements of a drawing', () => {
  it('are what was written', () => {
    const read = describeElements(draw(CACHE)).map(({ x, y, width, height, ...rest }) => {
      expect([x, y, width, height].every(Number.isInteger)).toBe(rest.kind !== 'arrow');
      return rest;
    });
    expect(read).toEqual(CACHE);
  });

  it('name everything that the form cannot say', () => {
    expect(describeElements(byHand())).toEqual([
      { id: 'pen', kind: 'freehand', color: undefined, x: 3, y: -40, width: 0, height: 0 },
      {
        id: 'box',
        kind: 'box',
        words: 'Client',
        x: 11,
        y: 20,
        width: 200,
        height: 80,
        more: ['color #123456, filled with transparent', 'group g1'],
      },
      { id: 'photo', kind: 'image', x: 400, y: 0, width: 50, height: 50 },
      { id: 'arrow', kind: 'arrow', from: 'box', to: 'photo', more: ['dashed', '3 points'] },
    ]);
  });
});
