import type { DocBlock } from '../entities/document';
import { createId } from '../ids';

/** Text from a plain field as a document: a paragraph for each line, with exactly what was typed. */
export const linesToBlocks = (text: string): DocBlock[] =>
  text.split('\n').map((line) => ({
    id: createId('blk'),
    type: 'paragraph',
    props: {},
    content: line ? [{ type: 'text', text: line, styles: {} }] : [],
    children: [],
  }));
