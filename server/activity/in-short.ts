import { onOneLine } from '@/domain';

const LENGTH = 80;

/** The beginning of a text, enough to recognize it. An emoji at the end is not cut in half. */
export function inShort(text: string): string {
  const line = onOneLine(text);
  if (line.length <= LENGTH) return line;
  const start = line.slice(0, LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${start.trimEnd()}…`;
}
