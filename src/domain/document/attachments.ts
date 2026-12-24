import type { Id } from '../entities/common';
import { attachmentIdFromUrl, type DocBlock } from '../entities/document';

/** The files that a document shows. */
export function referencedAttachmentIds(blocks: readonly DocBlock[]): Id[] {
  return blocks.flatMap((block) => {
    const id = attachmentIdFromUrl(String(block.props.url ?? ''));
    return [...(id ? [id] : []), ...referencedAttachmentIds(block.children)];
  });
}
