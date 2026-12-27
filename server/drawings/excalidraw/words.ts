/** Excalidraw's number for Nunito, in which the app writes. */
export const NUNITO = 6;

export interface Font {
  size: number;
  family: number;
  lineHeight: number;
}

/** Hundredths of the font size, measured in a browser and rounded up. */
const WIDTHS = new Map(
  Object.entries({
    25: "!',.:;ij",
    30: ' /I\\l|',
    37: '()J[]f`rt{}',
    45: '"*-?',
    50: '_csz',
    55: 'FLaekvxy',
    65: '$KPSTXY',
    70: '&BCRV…',
    77: 'ADGHNOQU',
    86: 'Mmw',
    100: '%@—→←',
    110: 'W',
  }).flatMap(([width, characters]) =>
    Array.from(characters, (it) => [it, Number(width) / 100] as const),
  ),
);
/** Every other letter and digit, for example "b", "đ" and "0". */
const USUAL = 0.6;
/** Chinese, Japanese and Korean characters, and pictures. */
const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/;
const EMOJI = /\p{Extended_Pictographic}/u;
/** They stand above and below a letter: "ế" is an "e" with two of them. */
const MARKS = /[\p{M}\u200d]/gu;

function widthOfCharacter(character: string): number {
  const known = WIDTHS.get(character);
  if (known !== undefined) return known;
  const letter = character.normalize('NFD').replace(MARKS, '');
  const width =
    letter === ''
      ? 0
      : (WIDTHS.get(letter) ?? (EMOJI.test(letter) ? 1.4 : WIDE.test(letter) ? 1.05 : USUAL));
  WIDTHS.set(character, width);
  return width;
}
/** Nobody has measured the other fonts, and most are wider. */
const OTHER_FONT = 1.2;

/** The server cannot measure text, so this is a little more than what a browser needs. */
export function widthOf(text: string, { size, family }: Font): number {
  let width = 0;
  for (const character of text) width += widthOfCharacter(character);
  return Math.ceil(width * size * (family === NUNITO ? 1 : OTHER_FONT));
}

/** As Excalidraw stores what somebody types. */
export const cleaned = (words: string): string =>
  words.replace(/\r\n?/g, '\n').replaceAll('\t', '        ').trim();

export interface Lines {
  /** With line breaks. */
  text: string;
  width: number;
  height: number;
}

/** Breaks words into lines that are not wider than `widest`, as Excalidraw does it when the user changes them. */
export function toLines(words: string, font: Font, widest: number): Lines {
  const lines = words.split('\n').flatMap((line) => wrapped(line, font, widest));
  return {
    text: lines.join('\n'),
    width: Math.max(...lines.map((line) => widthOf(line, font))),
    height: lines.length * font.size * font.lineHeight,
  };
}

function wrapped(line: string, font: Font, widest: number): string[] {
  if (widthOf(line, font) <= widest) return [line];
  const lines = [''];
  const fits = (text: string) => widthOf(text.trimEnd(), font) <= widest;
  for (const word of line.split(/(?<=[\s-])(?=\S)/)) {
    // A word that fits nowhere is broken where the line ends.
    for (const part of fits(word) ? [word] : word) {
      const longer = lines.at(-1)! + part;
      if (fits(longer) || !lines.at(-1)) lines[lines.length - 1] = longer;
      else lines.push(part);
    }
  }
  return lines.map((it) => it.trimEnd());
}

/** No line can be narrower than the longest word. */
const longestWord = (words: string, font: Font): number =>
  Math.max(...words.split(/\s+/).map((word) => widthOf(word, font)));

/** A few words stay in one line, and many make a block that is wider than high. */
const COMFORTABLE = 200;
/** A longer word is broken. */
const WIDEST_WORD = 400;

/** How wide the lines have to be, at least `least` if that is given. */
export function goodWidth(words: string, font: Font, least?: number): number {
  const word = Math.min(WIDEST_WORD, longestWord(words, font));
  if (least !== undefined) return Math.max(least, word);
  const block = Math.sqrt(2 * widthOf(words, font) * font.size * font.lineHeight);
  return Math.max(COMFORTABLE, word, Math.ceil(block));
}
