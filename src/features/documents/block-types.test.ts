import { describe, expect, it } from 'vitest';
import { findBlockTypes } from './block-types';

describe('looking for a block', () => {
  it.each([
    ['todo', 'To-do list'],
    ['hint', 'Callout'],
    ['box', 'Callout'],
    ['divider', 'Divider'],
    ['line', 'Divider'],
    ['fold', 'Toggle'],
    ['solution', 'Toggle'],
    ['h2', 'Heading 2'],
    ['warn', 'Warning'],
    ['code', 'Code'],
    ['Diagram', 'Diagram'],
    ['drawing', 'Diagram'],
    ['mindmap', 'Mindmap'],
    ['mind map', 'Mindmap'],
    ['ul', 'Bulleted list'],
  ])('finds by "%s" what is meant first', (query, label) => {
    expect(findBlockTypes(query)[0]?.label).toBe(label);
  });

  it('finds every kind of callout by the word', () => {
    expect(findBlockTypes('callout').map(({ label }) => label)).toEqual([
      'Callout',
      'Note',
      'Tip',
      'Important',
      'Warning',
      'Caution',
    ]);
  });

  it('finds nothing when nothing fits', () => {
    expect(findBlockTypes('zebra')).toEqual([]);
  });
});
