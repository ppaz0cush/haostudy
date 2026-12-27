import type { DocBlock, DocInline } from '../entities/document';
import { inlineContent, inlineToText } from '../document/plain-text';
import { sentencesOf } from './text-words';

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
export function cutOut(block: DocBlock, isWanted: (sentence: string) => boolean): DocBlock | null {
  const sentences = sentencesOf(block);
  const wanted = sentences.map(isWanted);
  if (!wanted.includes(true)) return null;
  const content = inlineContent(block);
  if (content.length === 0 || block.type === 'codeBlock' || !wanted.includes(false)) return block;
  const kept: DocInline[] = [];
  let from = 0;
  let to = 0;
  for (const [index, sentence] of sentences.entries()) {
    to += sentence.length;
    if (wanted[index] && wanted[index + 1]) continue;
    if (wanted[index]) {
      const isLast = !wanted.includes(true, index + 1);
      kept.push(
        ...slice(content, from, isLast ? to - sentence.length + sentence.trimEnd().length : to),
      );
    }
    from = to;
  }
  return { ...block, content: kept };
}
