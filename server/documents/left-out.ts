import { BLOCK_KINDS, propertiesOf, type DocBlock } from '@/domain';
import type { SentBlock } from './schema';

const idsIn = (blocks: readonly SentBlock[]): (string | undefined)[] =>
  blocks.flatMap(({ id, children = [] }) => [id, ...idsIn(children)]);

const kindOf = (type: string) => (Object.hasOwn(BLOCK_KINDS, type) ? BLOCK_KINDS[type] : undefined);

/** Only what the new kind can have: a paragraph that becomes a heading stays red, and an image that becomes one has no address any more. */
function propsFor(type: string, before: DocBlock): DocBlock['props'] {
  if (type === before.type) return before.props;
  const kind = kindOf(type);
  const known = kind ? propertiesOf(kind) : {};
  return Object.fromEntries(
    Object.entries(before.props).filter(([name]) => Object.hasOwn(known, name)),
  );
}

/** The words of a paragraph can become a heading, and those of a table cannot. */
function contentFor(type: string, before: DocBlock): DocBlock['content'] {
  const isText = ['inline', 'plain'].includes(kindOf(type)?.content ?? '');
  return type === before.type || (isText && Array.isArray(before.content))
    ? before.content
    : undefined;
}

/**
 * Completes blocks that are in the text already. Who only wants to change some words easily forgets to send the rest, and what is nested below a
 * block or its color would be gone without a word.
 */
export function withLeftOut(
  sent: readonly SentBlock[],
  existing: ReadonlyMap<string, DocBlock>,
): SentBlock[] {
  const named = new Set(idsIn(sent));
  // What was sent for another place has moved there.
  const staying = (blocks: readonly DocBlock[]): DocBlock[] =>
    blocks
      .filter(({ id }) => !named.has(id))
      .map((block) => ({ ...block, children: staying(block.children) }));
  const complete = ({ children, ...block }: SentBlock): SentBlock => {
    const before = existing.get(block.id ?? '');
    if (!before) return { ...block, ...(children && { children: children.map(complete) }) };
    const content = block.content ?? contentFor(block.type, before);
    return {
      ...block,
      props: { ...propsFor(block.type, before), ...block.props },
      ...(content !== undefined && { content }),
      children: children?.map(complete) ?? staying(before.children),
    };
  };
  return sent.map(complete);
}
