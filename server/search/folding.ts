import { normalizeText } from '@/domain';

/** Latin with everything that Vietnamese needs, Greek and Cyrillic. */
const ALPHABETS = [
  [0x00c0, 0x052f],
  [0x1e00, 0x1fff],
] as const;

/** Marks that `normalizeText` removes: those that also occur alone, and those that belong to the letter before them. */
const LONELY_MARKS = ['^', '`', '¨', '¯', '´', '·', '¸'];
const COMBINING_MARKS = Array.from({ length: 0x29 }, (_, index) =>
  String.fromCodePoint(0x0300 + index),
);

/** For every letter those that count as the same, for example à, Ấ and ã for a. */
const VARIANTS = new Map<string, string[]>();
for (const [first, last] of ALPHABETS) {
  for (let code = first; code <= last; code++) {
    const letter = String.fromCodePoint(code);
    const plain = normalizeText(letter);
    if (plain === letter || plain.length !== 1) continue;
    VARIANTS.set(plain, [...(VARIANTS.get(plain) ?? []), letter]);
  }
}

/** SQLite refuses expressions that are nested too deep. */
const MOST_NESTED = 60;

const replaceAll = (expression: string, letters: readonly string[], plain: string): string =>
  letters.reduce((inner, letter) => `replace(${inner}, '${letter}', '${plain}')`, expression);

/**
 * `normalizeText` for the column `text` of the table `from`, in SQL: loading all texts into the server to search them
 * there would take far more time than a request has. Only letters that somebody searches for are replaced, and
 * texts without any accents are left alone.
 *
 * Returns parts for WITH, and the name of the last one.
 */
export function foldText(
  from: string,
  columns: readonly string[],
  words: readonly string[],
): { parts: string[]; result: string } {
  const letters = [...new Set(words.join(''))].filter((letter) => VARIANTS.has(letter));
  const replacements = [
    ...COMBINING_MARKS.map((mark) => [mark, ''] as const),
    ...letters.flatMap((plain) =>
      (VARIANTS.get(plain) ?? []).map((variant) => [variant, plain] as const),
    ),
  ];
  const others = columns.join(', ');
  const parts = [
    `folded0 AS MATERIALIZED (SELECT ${others},
       ${replaceAll('lower(text)', LONELY_MARKS, '')} AS text,
       text GLOB '*[\u00c0-\u1fff]*' AS hasAccents FROM ${from})`,
  ];
  for (let start = 0; start < replacements.length; start += MOST_NESTED) {
    const expression = replacements
      .slice(start, start + MOST_NESTED)
      .reduce((inner, [letter, plain]) => replaceAll(inner, [letter], plain), 'text');
    parts.push(
      `folded${parts.length} AS MATERIALIZED (SELECT ${others},
         CASE WHEN hasAccents THEN ${expression} ELSE text END AS text,
         hasAccents FROM folded${parts.length - 1})`,
    );
  }
  return { parts, result: `folded${parts.length - 1}` };
}
