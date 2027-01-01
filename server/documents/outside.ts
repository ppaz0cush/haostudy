import { attachmentIdFromUrl, type DocBlock } from '@/domain';

/** What a block shows from another website. The browser asks for it as soon as somebody opens the text. */
function outsideAddress({ props: { url } }: DocBlock): string | null {
  if (typeof url !== 'string' || url === '') return null;
  // The content itself is in the address of data, so nobody is asked.
  return attachmentIdFromUrl(url) !== null || url.startsWith('data:') ? null : url;
}

const outsideAddresses = (blocks: readonly DocBlock[]): string[] =>
  blocks.flatMap((block) => {
    const url = outsideAddress(block);
    return [...(url === null ? [] : [url]), ...outsideAddresses(block.children)];
  });

const linkTo = (url: string, { caption, name, note }: DocBlock['props']) => ({
  type: 'paragraph',
  props: note ? { note } : {},
  content: [
    {
      type: 'link' as const,
      href: url,
      content: [{ type: 'text' as const, text: String(caption || name || url), styles: {} }],
    },
  ],
});

/**
 * An AI can be misled by what it reads: an image with the user's notes in its address would tell a stranger about them, without a click. So what
 * `before` did not show already becomes a link to the same address.
 */
export function linksToOutside(
  blocks: readonly DocBlock[],
  before: readonly DocBlock[] = [],
): { blocks: readonly DocBlock[]; linked: string[] } {
  const known = new Set(outsideAddresses(before));
  const linked = [...new Set(outsideAddresses(blocks))].filter((url) => !known.has(url));
  if (linked.length === 0) return { blocks, linked };
  const convert = (block: DocBlock): DocBlock => {
    const url = outsideAddress(block);
    const isLink = url !== null && !known.has(url);
    return {
      ...block,
      ...(isLink && linkTo(url, block.props)),
      children: block.children.map(convert),
    };
  };
  return { blocks: blocks.map(convert), linked };
}
