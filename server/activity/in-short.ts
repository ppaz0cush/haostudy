import { onOneLine } from '@/domain';

/** The beginning of a text, enough to recognize it. An emoji at the end is not cut in half. */
export function inShort(text: string, length = 80): string {
  const line = onOneLine(text);
  if (line.length <= length) return line;
  const start = line.slice(0, length - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${start.trimEnd()}…`;
}
