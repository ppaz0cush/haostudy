/** How high text of the user becomes where he writes it, in tables and on canvases. More lines than these are kept, of course. */
export const MAX_LINES = 5;

/** How many lines are shown of a text that is not wrapped. */
export function shownLines(text: string): number {
  let lines = 1;
  for (let at = text.indexOf('\n'); at >= 0 && lines < MAX_LINES; at = text.indexOf('\n', at + 1)) {
    lines++;
  }
  return lines;
}

/** For places with a single line, and to compare names: a line break is like a space there. Single spaces are
 * skipped, because thousands of titles are compared at once. */
export const onOneLine = (text: string): string => text.replace(/\s\s+|[^\S ]/g, ' ').trim();

/** Of a name with several lines, lists and drawings in Tech and Life show the first one. */
export const firstLine = (text: string): string => onOneLine(/\S[^\n]*/.exec(text)?.[0] ?? '');
