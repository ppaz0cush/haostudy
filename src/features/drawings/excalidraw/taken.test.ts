import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { expect, it } from 'vitest';
import { asNew, take } from './taken';

const shape = (id: string, more: object = {}) =>
  ({
    id,
    type: 'rectangle',
    groupIds: [],
    boundElements: null,
    ...more,
  }) as unknown as ExcalidrawElement;

const all = [
  shape('box', {
    boundElements: [
      { id: 'words', type: 'text' },
      { id: 'arrow', type: 'arrow' },
    ],
    groupIds: ['group'],
  }),
  shape('words', { type: 'text', containerId: 'box' }),
  shape('arrow', {
    type: 'arrow',
    startBinding: { elementId: 'box' },
    endBinding: { elementId: 'other' },
  }),
  shape('other', { boundElements: [{ id: 'arrow', type: 'arrow' }] }),
];

it('takes the words of a box with it, and lets go of what stays behind', () => {
  const [box, words, ...rest] = asNew(take(all, {}, ['box'])).elements;
  expect(rest).toEqual([]);
  expect(box!.id).not.toBe('box');
  expect(words).toMatchObject({ containerId: box!.id });
  expect(box!.boundElements).toEqual([{ id: words!.id, type: 'text' }]);
});

it('keeps an arrow only at what comes along', () => {
  const { elements } = asNew(take(all, {}, ['box', 'arrow']));
  const box = elements.find(({ type }) => type === 'rectangle')!;
  expect(elements.find(({ type }) => type === 'arrow')).toMatchObject({
    startBinding: { elementId: box.id },
    endBinding: null,
  });
  expect(all[0]!.id).toBe('box');
});

it('can be pasted twice', () => {
  const taken = take(all, {}, ['box']);
  expect(asNew(taken).elements[0]!.id).not.toBe(asNew(taken).elements[0]!.id);
});
