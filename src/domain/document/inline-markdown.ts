import type { DocInline, DocText } from '../entities/document';
import { groupByNote } from './noted';

/** What a line of Markdown can have in it: that of a page, that of a page with its notes, and that of a note. */
export interface InlineRules {
  /** Within a note, the signs of what it cannot have are only signs, and an address is a link. */
  isNote?: boolean;
  /** The notes of the page, for which `{>>3<<}` stands. Without them, these signs have no meaning. */
  notes?: readonly string[] | null;
}

/** A character with its backslash is one, so that "\*" never ends what a "*" has begun. */
const ANYWHERE = [
  /\\(?<escaped>[\\`*_{}[\]()#+\-.!|<>~])/,
  /(?<!`)(?<ticks>`+)(?!`)(?<code>.+?)(?<!`)\k<ticks>(?!`)/,
  /\[(?<label>(?:\\.|[^\]\\])+)\]\((?<href>(?:[^()\s]|\([^()\s]*\))+)\)/,
  /\*\*\*(?<both>(?:\\.|[^\\])+?)\*\*\*/,
  /\*\*(?<bold>(?:\\.|[^\\])+?)\*\*/,
];
const ON_PAGE = [
  /__(?<boldAlt>(?:\\.|[^\\])+?)__/,
  /~~(?<strike>(?:\\.|[^\\])+?)~~/,
  /(?<![\w*])\*(?<italic>(?:\\.|[^\s*\\])(?:(?:\\.|[^*\\])*(?:\\.|[^\s*\\]))?)\*(?![\w*])/,
  /(?<!\w)_(?<italicAlt>(?:\\.|[^\s_\\])(?:(?:\\.|[^_\\])*(?:\\.|[^\s_\\]))?)_(?!\w)/,
];
const NOTED = [
  /\{==(?<noted>(?:\\.|[^\\])+?)==\}\{>>(?<noteAt>\d+)<<\}/,
  /\{>>(?<looseAt>\d+)<<\}/,
];
/** With brackets in it, as at Wikipedia, and without the full stop behind it. */
const ADDRESS =
  /(?<!\w)https?:\/\/(?:[^\s<>()[\]*`\\]|\([^\s<>()[\]*`\\]*\))*(?:[^\s<>()[\]*`\\.,;:!?'"]|\([^\s<>()[\]*`\\]*\))/;
const IN_NOTE = [
  new RegExp(`(?<address>${ADDRESS.source})`),
  // Whoever writes a note marks a part of a word as well.
  /\*(?<italic>(?:\\.|[^\s*\\])(?:(?:\\.|[^*\\])*(?:\\.|[^\s*\\]))?)\*/,
];

const anyOf = (...parts: readonly RegExp[]) =>
  new RegExp(parts.map(({ source }) => source).join('|'));
const PAGE = anyOf(...ANYWHERE, ...ON_PAGE);
const PAGE_WITH_NOTES = anyOf(...NOTED, ...ANYWHERE, ...ON_PAGE);
const NOTE = anyOf(...IN_NOTE, ...ANYWHERE);

const text = (value: string, styles: DocText['styles'] = {}): DocText => ({
  type: 'text',
  text: value,
  styles,
});

/**
 * Code gets no other formatting and is not part of links, because the editor cannot open that. Only a note can be on it. Also, nobody writes a link into a link.
 */
export function parseInline(
  source: string,
  rules: InlineRules = {},
  styles: DocText['styles'] = {},
): DocInline[] {
  const { isNote, notes } = rules;
  const signs = isNote ? NOTE : notes ? PAGE_WITH_NOTES : PAGE;
  const result: DocInline[] = [];
  let rest = source;
  let plain = '';
  const flushPlain = () => {
    if (plain) result.push(text(plain, styles));
    plain = '';
  };
  const parse = (inner: string, more: DocText['styles']) =>
    void result.push(...parseInline(inner, rules, { ...styles, ...more }));
  while (rest) {
    const match = signs.exec(rest);
    if (!match) break;
    const [whole] = match;
    const found = match.groups!;
    plain += rest.slice(0, match.index);
    rest = rest.slice(match.index + whole.length);
    if (found.escaped !== undefined || found.looseAt !== undefined) {
      plain += found.escaped ?? `{>>${notes?.[Number(found.looseAt)] ?? ''}<<}`;
      continue;
    }
    flushPlain();
    const { code, label, href, both, strike, address, noted, noteAt } = found;
    const bold = found.bold ?? found.boldAlt;
    const italic = found.italic ?? found.italicAlt;
    if (code !== undefined) {
      const { note } = styles;
      result.push(text(withoutPadding(code), { code: true, ...(note && { note }) }));
    } else if (label !== undefined && href !== undefined) {
      const content = parseInline(label, rules, styles).flatMap((item) =>
        item.type === 'link' ? item.content : item,
      );
      result.push({
        type: 'link',
        href,
        content: content.map((item) => {
          const { code: _, ...look } = item.styles;
          return text(item.text, { ...styles, ...look });
        }),
      });
    } else if (address !== undefined) {
      result.push({ type: 'link', href: address, content: [text(address, styles)] });
    } else if (noted !== undefined) parse(noted, { note: notes?.[Number(noteAt)] ?? '' });
    else if (both !== undefined) parse(both, { bold: true, italic: true });
    else if (bold !== undefined) parse(bold, { bold: true });
    else if (strike !== undefined) parse(strike, { strike: true });
    else parse(italic!, { italic: true });
  }
  plain += rest;
  flushPlain();
  return result;
}

const withoutPadding = (code: string): string => /^ (.*[^ ].*) $/.exec(code)?.[1] ?? code;

/** The text of a page in one line. Words with a note are `{==words==}{>>note<<}`. */
export const writeInline = (content: readonly DocInline[]): string =>
  groupByNote(content)
    .map(({ note, content: words }) => {
      const written = writeItems(words, Boolean(note));
      return note && written ? `{==${written}==}${writeNoteSign(note)}` : written;
    })
    .join('');

const writeItems = (content: readonly DocInline[], isInNote: boolean): string =>
  content
    .map((item) => {
      if (item.type !== 'link') return writeText(item, escapeOnPage);
      const label = isInNote ? writeItems(item.content, true) : writeInline(item.content);
      return `[${label}](${item.href})`;
    })
    .join('');

/** What somebody writes about these tags must not fold anything. */
const FOLD_TAG = /<(?=\/?(?:details|summary|aside|h[1-6])\b)/gi;

const escapeOnPage = (words: string, { strike }: DocText['styles']): string => {
  // One "~" often stands for "about", and is only a mark together with another one.
  const marks = strike ? /[\\`*_[\]~]/g : /[\\`*_[\]]|~(?=~)/g;
  return words
    .replace(marks, '\\$&')
    .replace(FOLD_TAG, '\\$&')
    .replace(/\{(?===|>>)/g, '\\{')
    .replace(/==\}/g, '==\\}');
};

function writeText(
  { text: words, styles }: DocText,
  escape: (words: string, styles: DocText['styles']) => string,
): string {
  if (!words) return '';
  if (styles.code) return writeInlineCode(words);
  const core = words.trim();
  if (!core) return words;
  // Spaces stay outside of the marks: Markdown ignores marks that have a space inside.
  const start = words.indexOf(core);
  const before = words.slice(0, start);
  const after = words.slice(start + core.length);
  let result = escape(core, styles);
  if (styles.strike) result = `~~${result}~~`;
  if (styles.italic) result = `*${result}*`;
  if (styles.bold) result = `**${result}**`;
  return before + result + after;
}

/** More backticks than the code has in a row, because as many would end it. */
export const longerThanIn = (code: string, atLeast: number): string =>
  '`'.repeat(Math.max(atLeast, ...(code.match(/`+/g) ?? []).map((run) => run.length + 1)));

function writeInlineCode(code: string): string {
  const marks = longerThanIn(code, 1);
  // One space at each end belongs to the marks. Backticks need it, and spaces of the code would be taken for it.
  const space = /^`|`$|^ .*[^ ].* $/.test(code) ? ' ' : '';
  return marks + space + code + space + marks;
}

const ADDRESSES = new RegExp(`(${ADDRESS.source})`);

/** An address keeps its letters, because it is read as one. */
const escapeInNote = (words: string): string =>
  words
    .split(ADDRESSES)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/[\\`*[\]]/g, '\\$&')))
    .join('');

const IS_ADDRESS = new RegExp(`^${ADDRESS.source}$`);
const ENDS_ADDRESS = /^[.,;:!?'"]*(?:\s|$)/;
const IS_TARGET = /^(?:[^()\s]|\([^()\s]*\))+$/;
const SIGN_IN_ADDRESS: Record<string, string> = { '(': '%28', ')': '%29' };

/** A line of a note. */
export const writeNoteLine = (content: readonly DocInline[]): string =>
  content
    .map((item, index) => {
      if (item.type !== 'link') return writeText(item, escapeInNote);
      const label = item.content.map((part) => writeText(part, escapeInNote)).join('');
      const next = content[index + 1];
      const isPlain =
        label === item.href &&
        IS_ADDRESS.test(label) &&
        (!next || (next.type === 'text' && ENDS_ADDRESS.test(next.text)));
      if (isPlain) return label;
      const href = IS_TARGET.test(item.href)
        ? item.href
        : item.href.replace(/[()\s]/g, (sign) => SIGN_IN_ADDRESS[sign] ?? encodeURIComponent(sign));
      return `[${label}](${href})`;
    })
    .join('');

/** What ends a line of a note, or the note itself, where it stands within the text of a page. */
const ENDS = String.raw`(?:br ?\/?>|<\})`;
const TO_ESCAPE = new RegExp(String.raw`<(?=\\*${ENDS})`, 'g');
const TO_READ = new RegExp(String.raw`<br ?\/?>|<\\(?=\\*${ENDS})`, 'g');

/** In one line, whatever the note has. */
export const writeNoteSign = (note: string): string =>
  `{>>${note.replace(TO_ESCAPE, '<\\').replaceAll('\n', '<br>')}<<}`;

const readNoteSign = (written: string): string =>
  written.replace(TO_READ, (sign) => (sign.startsWith('<\\') ? '<' : '\n'));

/** Code, and what has a backslash, so that nothing in them is taken for a note. */
const CODE_BLOCK =
  /^[ \t>]*(?<fence>`{3,}(?!.*`)|~{3,})[^\n]*[\s\S]*?(?:\n[ \t>]*\k<fence>[`~]*[ \t]*$|(?![\s\S]))/;
const WITH_NOTES = new RegExp(
  [
    CODE_BLOCK,
    /\\[\s\S]/,
    /(?<!`)(?<ticks>`+)(?!`)[^\n]+?(?<!`)\k<ticks>(?!`)/,
    /\{>>(?<note>[\s\S]*?)<<\}/,
  ]
    .map(({ source }) => source)
    .join('|'),
  'gm',
);

/**
 * A note can have several lines and any signs. So the notes are taken out before anybody looks for blocks, and `{>>3<<}` stays in their place.
 */
export function takeNotes(markdown: string): { markdown: string; notes: string[] } {
  const notes: string[] = [];
  if (!markdown.includes('{>>')) return { markdown, notes };
  const rest = markdown.replace(WITH_NOTES, (whole: string, ...more: unknown[]) => {
    const { note } = more.at(-1) as { note?: string };
    if (note === undefined) return whole;
    return `{>>${notes.push(readNoteSign(note)) - 1}<<}`;
  });
  return { markdown: rest, notes };
}
