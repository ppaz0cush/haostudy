/** How text is measured and broken into lines on a canvas that we draw ourselves, so that it looks the same in its picture, where no browser breaks lines. */
export const FONT = "'Inter Variable', ui-sans-serif, system-ui, 'Segoe UI', sans-serif";

/** The width of a line of text in pixels. */
export type Measure = (text: string, size: number, weight: number) => number;

let context: CanvasRenderingContext2D | null = null;
export const measure: Measure = (text, size, weight) => {
  context ??= document.createElement('canvas').getContext('2d')!;
  context.font = `${weight} ${size}px ${FONT}`;
  return context.measureText(text).width;
};

/** The size of everything depends on it, so it has to be there, also the part for Vietnamese. */
export async function loadFont(): Promise<void> {
  const weights = [450, 500, 600, 650];
  await Promise.all(weights.map((weight) => document.fonts.load(`${weight} 14px ${FONT}`, 'Aạđ')));
}

/** An emoji, or a letter with its accents, stays one. */
const segmenter = new Intl.Segmenter();
const lettersOf = (text: string) => Array.from(segmenter.segment(text), ({ segment }) => segment);

/** Breaks at spaces, and inside of a word only when it is wider than there is room. */
export function breakLines(
  text: string,
  room: number,
  widthOf: (text: string) => number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(?<=\s)/)) {
      if (line && widthOf((line + word).trimEnd()) > room) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += word;
      while (widthOf(line.trimEnd()) > room) {
        const letters = lettersOf(line);
        let count = letters.length - 1;
        while (count > 1 && widthOf(letters.slice(0, count).join('')) > room) count--;
        // Not even one letter fits.
        if (count < 1) break;
        lines.push(letters.slice(0, count).join(''));
        line = letters.slice(count).join('');
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
