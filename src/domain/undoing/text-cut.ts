import type { DocBlock, DocInline } from '../entities/document';
import { inlineToText } from '../document/inline-text';
import { inlineContent } from '../document/plain-text';
import { sentencesOf, type Sentence } from './text-words';

/** The text from one place to another, as it looks. */
function slice(content: readonly DocInline[], from: number, to: number): DocInline[] {
  let start = 0;
  return content.flatMap((item): DocInline[] => {
    const text = inlineToText([item]);
    const [first, last] = [Math.max(0, from - start), Math.max(0, to - start)];
    start += text.length;
    if (!text.slice(first, last)) return [];
    return 'content' in item
      ? [{ ...item, content: slice(item.content, first, last) as typeof item.content }]
      : [{ ...item, text: text.slice(first, last) }];
  });
}

/** A block with only those of its sentences that are wanted, or null. Tables, code and pictures are of no use in parts. */
export function cutOut(
  block: DocBlock,
  isWanted: (sentence: Sentence) => boolean,
): DocBlock | null {
  const sentences = sentencesOf(block);
  const wanted = sentences.map(isWanted);
  if (!wanted.includes(true)) return null;
  const content = inlineContent(block);
  if (content.length === 0 || block.type === 'codeBlock' || !wanted.includes(false)) return block;
  const kept: DocInline[] = [];
  const { length } = inlineToText(content);
  let from = 0;
  let to = 0;
  for (const [index, { text }] of sentences.entries()) {
    to += text.length;
    // Behind the text are the words of its notes. One of them cannot be there without what it is on.
    if (to > length) {
      if (wanted[index]) return block;
      continue;
    }
    if (wanted[index] && wanted[index + 1]) continue;
    if (wanted[index]) {
      const isLast = !wanted.includes(true, index + 1);
      kept.push(...slice(content, from, isLast ? to - text.length + text.trimEnd().length : to));
    }
    from = to;
  }
  const { note: _, ...props } = block.props;
  return { ...block, props, content: kept };
}
