import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import { findPassage } from './passage';

const block = (id: string, text: string, children: DocBlock[] = []): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children,
});
const cell = (text: string) => ({
  type: 'tableCell' as const,
  content: [{ type: 'text' as const, text, styles: {} }],
});

const BLOCKS: DocBlock[] = [
  block('intro', 'Tickets are sold in seconds'),
  block('list', 'Deep dives', [block('inner', 'How to avoid overselling')]),
  block('again', 'Overselling happens without a lock'),
  {
    id: 'table',
    type: 'table',
    props: {},
    content: {
      type: 'tableContent',
      rows: [{ cells: [cell('Way'), cell('Cost')] }, { cells: [cell('Queue'), cell('Latency')] }],
    },
    children: [],
  },
  { id: 'picture', type: 'drawing', props: { drawingId: 'drw_1' }, children: [] },
];

describe('the passage of a document', () => {
  it('is the first one that has the words, also within other blocks', () => {
    expect(findPassage(BLOCKS, ['overselling'])).toEqual({
      blockId: 'inner',
      text: 'How to avoid overselling',
      isDrawn: false,
    });
  });

  it('is the one with the most words', () => {
    expect(findPassage(BLOCKS, ['overselling', 'lock'])?.blockId).toBe('again');
  });

  it('is one row of a table', () => {
    expect(findPassage(BLOCKS, ['latency'])).toMatchObject({
      blockId: 'table',
      text: 'Queue | Latency',
    });
  });

  it('is the drawing that has them', () => {
    expect(findPassage(BLOCKS, ['gateway'], { drw_1: 'Client\nAPI Gateway' })).toEqual({
      blockId: 'picture',
      text: 'API Gateway',
      isDrawn: true,
      drawingId: 'drw_1',
    });
  });

  it('is missing when no block has any of them', () => {
    expect(findPassage(BLOCKS, ['gateway'], {})).toBeNull();
  });
});
