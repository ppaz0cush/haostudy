import { noteWords } from './notes';

/** What the search and descriptions get of something drawn. A note is a line of its own, after what it is on. */
export const linesOfWords = (drawn: readonly { text: string; note?: string }[]): string =>
  drawn
    .flatMap(({ text, note = '' }) => [text.trim(), noteWords(note).trim()])
    .filter(Boolean)
    .join('\n');
