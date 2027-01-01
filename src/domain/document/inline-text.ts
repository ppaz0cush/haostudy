import type { DocInline } from '../entities/document';

export const inlineToText = (content: readonly DocInline[]): string =>
  content.map((item) => ('content' in item ? inlineToText(item.content) : item.text)).join('');
