import { beginningOfMermaid, splitMermaid } from './kinds';

/**
 * Code as AIs write it, so that Mermaid can draw it. What works stays as it is, letter by letter, and what is not known stays as well: then Mermaid says what is wrong. Words that Mermaid would leave out
 * without saying so count as wrong. Everything here was tried with Mermaid 13.
 */
export function repairMermaid(code: string): string {
  const repair = REPAIRS[beginningOfMermaid(code) ?? ''];
  if (!repair) return code;
  const [settings, diagram] = splitMermaid(code);
  return settings + repair(diagram);
}

const isComment = (line: string): boolean => /^\s*%%/.test(line);
const inLines = (diagram: string, change: (line: string) => string): string =>
  diagram
    .split('\n')
    .map((line) => (isComment(line) ? line : change(line)))
    .join('\n');

/** The same without lines whose quotation marks go on in the next ones. Nobody writes those by mistake. */
function inWholeLines(diagram: string, change: (line: string) => string): string {
  let isOpen = false;
  return inLines(diagram, (line) => {
    const wasOpen = isOpen;
    if ((line.match(/"/g)?.length ?? 0) % 2 === 1) isOpen = !isOpen;
    return wasOpen || isOpen ? line : change(line);
  });
}

/** Where quotation marks are signs of Mermaid and no words. */
const straighten = (text: string): string => text.replace(/[“”„]/g, '"');

/** The same for a line in which words of the user can follow after a colon. */
const straightenBeforeText = (line: string): string =>
  line.replace(/^[^:]*/, (beginning) => straighten(beginning));

const ENTITY = /#\w+;/;
/** A sign as Mermaid writes one that would mean something. */
const SIGN_CODES: Readonly<Record<string, string>> = {
  '"': '#quot;',
  ';': '#59;',
  '#': '#35;',
  '(': '#40;',
  ')': '#41;',
  '[': '#91;',
  ']': '#93;',
  '{': '#123;',
  '}': '#125;',
};
const encode = (text: string, signs: RegExp): string =>
  text
    .split(new RegExp(`(${ENTITY.source})`))
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(signs, (sign) => SIGN_CODES[sign]!),
    )
    .join('');

/** Typing programs make one long line of two short ones. */
const withShortDashes = (text: string): string => text.replace(/-*[—–][-—–]*(?=>)/g, '--');

// ── Flowcharts ───────────────────────────────────────────────────────────────

const SHAPES: readonly (readonly [open: string, close: string])[] = [
  ['(((', ')))'],
  ['((', '))'],
  ['([', '])'],
  ['[[', ']]'],
  ['[(', ')]'],
  ['{{', '}}'],
  ['[/', '/]'],
  ['[/', '\\]'],
  ['[\\', '\\]'],
  ['[\\', '/]'],
  ['[', ']'],
  ['(', ')'],
  ['{', '}'],
];
/** What can follow a box. So a bracket before anything else belongs to its words. */
const AFTER_BOX = /^\s*(?:$|;|&|:::|@\{|%%|<?--|<?-\.|<?==|~~~|[ox]--|[—–]|\|)/;
/** These say nothing about boxes and arrows. */
const STATEMENT = /^\s*(?:style|classDef|class|click|linkStyle|direction|accTitle|accDescr)\b/;
/** Words in the middle of an arrow, in which brackets are allowed: “-- send(msg) -->”. */
const WORDS_IN_ARROW = /^(?:--|-\.|==)\s[^|\n]*?\s(?:--+[->ox]|\.+->?|==+[=>])/;

const isQuoted = (words: string): boolean => /^\s*"[^"]+"\s*$/.test(words);
const quote = (words: string): string => {
  const inner = words.trim();
  const whole = /^"(.*)"$/s.exec(inner)?.[1] ?? inner;
  return `"${encode(whole, /"/g) || ' '}"`;
};

function repairFlowchart(diagram: string): string {
  return inWholeLines(diagram, (line) => {
    if (STATEMENT.test(line) || /^\s*end\s*;?\s*$/.test(line)) return line;
    const [, subgraph = '', title = ''] = /^(\s*subgraph\s+)(.*?)\s*$/.exec(line) ?? [];
    if (subgraph && !/^[\w.-]+\s*\[.*\]$/.test(title)) {
      const isFine = isQuoted(title) || !/[()[\]{}"“”]/.test(title);
      return isFine ? line : subgraph + quote(straighten(title));
    }
    return repairBoxes(line);
  });
}

/** One line of boxes and arrows. */
function repairBoxes(line: string): string {
  let result = '';
  let between = '';
  const add = (words: string) => {
    result += repairBetween(between) + words;
    between = '';
  };
  let at = 0;
  while (at < line.length) {
    const rest = line.slice(at);
    const isNewShape = rest.startsWith('@{') && rest.indexOf('}');
    const arrow = WORDS_IN_ARROW.exec(rest)?.[0];
    const [, onArrow] = /^\|([^|]*)\|/.exec(rest) ?? [];
    const box = findBox(rest, line[at - 1]);
    if (rest.startsWith('%%')) {
      // Behind something else, Mermaid takes it for a mistake.
      between = between.trimEnd();
      break;
    } else if (isNewShape) {
      add(isNewShape > 0 ? rest.slice(0, isNewShape + 1) : rest);
      at += isNewShape > 0 ? isNewShape + 1 : rest.length;
    } else if (arrow) {
      add(arrow);
      at += arrow.length;
    } else if (onArrow !== undefined) {
      const isFine = isQuoted(onArrow) || !/[()[\]{}"]/.test(onArrow);
      add(isFine ? `|${onArrow}|` : `|${quote(onArrow)}|`);
      at += onArrow.length + 2;
    } else if (box) {
      const { open, words, close } = box;
      const isFine =
        isQuoted(words) ||
        (!/[()[\]{}"|]/.test(words) && words.trim() && !(open === '[' && /^\s*[/\\]/.test(words)));
      add(open + (isFine ? words : quote(words)) + close);
      at += open.length + words.length + close.length;
    } else {
      between += line[at];
      at += 1;
    }
  }
  add('');
  return result;
}

/** The box that begins here. Of several shapes, it is the one that ends first. */
function findBox(
  rest: string,
  before: string | undefined,
): { open: string; words: string; close: string } | null {
  if (!/^[([{]/.test(rest) || !before || !/[\w\]\s.-]/.test(before)) return null;
  let best: { open: string; words: string; close: string } | null = null;
  let bestEnd = Number.POSITIVE_INFINITY;
  for (const [open, close] of SHAPES) {
    if (!rest.startsWith(open)) continue;
    for (let end = rest.indexOf(close, open.length); end >= 0; end = rest.indexOf(close, end + 1)) {
      const next = end + close.length;
      if (!AFTER_BOX.test(rest.slice(next))) continue;
      if (next < bestEnd) {
        best = { open, words: rest.slice(open.length, end), close };
        bestEnd = next;
      }
      break;
    }
  }
  return best;
}

/** Ids and arrows. “end” is the end of a group, and no id. */
const repairBetween = (text: string): string =>
  withShortDashes(text).replace(/(?<![\w.-])end(?![\w.-])/g, 'End');

// ── Sequence diagrams ────────────────────────────────────────────────────────

const HEADS = String.raw`(?:<<)?--?>>?`;
/** They can also be in the name of a participant, such as “kube-xray”, so they only count where there is no other arrow. */
const OTHER_ARROWS = String.raw`--?(?:x|\)|[|/\\]+)`;
const messageWith = (arrow: string) =>
  new RegExp(
    String.raw`^(\s*)([^\s:][^:]*?)(\s*(?:${arrow}))(\s*[+-]?)(\s*)([^\s:][^:]*?)(\s*)(?=:|$)`,
  );
const [MESSAGE, OTHER_MESSAGE] = [HEADS, OTHER_ARROWS].map(messageWith) as [RegExp, RegExp];
const isMessage = (text: string): boolean => /^[^:;]*--?(?:>|x|\))[^:;]*:/.test(text);
/** One without words, for which Mermaid wants the colon nevertheless. */
const SILENT_MESSAGE = /^\s*[^\s:]+\s*--?>>?\s*[+-]?[^\s:]+$/;

/** Where the words of a line begin. What stands before them has signs that mean something. */
const BEFORE_WORDS =
  /^\s*(?:(?:participant|actor)\b.*?\sas\s|(?:loop|alt|else|opt|par|and|critical|option|break|title)\b|(?!\s*(?:links?|properties|details|rect|box)\b)[^:]*:)/;

/** “;” begins another statement, and “#” something that is not shown. So both are written in another way in the words of the user. */
function encodeWords(line: string, before: RegExp): string {
  const [beginning = ''] = before.exec(line) ?? [];
  if (!beginning) return line;
  const words = line.slice(beginning.length);
  const parts = words.split(new RegExp(`(${ENTITY.source})`));
  const isLast = (index: number, at: number) =>
    !(parts[index]!.slice(at + 1) + parts.slice(index + 1).join('')).trim();
  return (
    beginning +
    parts
      .map((part, index) =>
        index % 2 === 1
          ? part
          : part.replace(/[;#]/g, (sign, at: number) => {
              const isEnd = sign === ';' && (isLast(index, at) || isMessage(part.slice(at + 1)));
              return isEnd ? sign : SIGN_CODES[sign]!;
            }),
      )
      .join('')
  );
}

function repairSequence(diagram: string): string {
  /** How often each participant is at work. AIs end that in both branches of an “alt”, and Mermaid counts through. */
  const active = new Map<string, number>();
  const begin = (name: string) => active.set(name, (active.get(name) ?? 0) + 1);
  const end = (name: string): boolean => {
    const count = active.get(name) ?? 0;
    if (count > 0) active.set(name, count - 1);
    return count > 0;
  };
  return inLines(diagram, (written) => {
    const line = SILENT_MESSAGE.test(written.trimEnd()) ? `${written.trimEnd()}: ` : written;
    const [, command, named = ''] = /^\s*(activate|deactivate)\s+(.+?)\s*;?\s*$/.exec(line) ?? [];
    if (command === 'activate') begin(named);
    if (command === 'deactivate' && !end(named)) return '';
    if (command) return line;
    const repaired = encodeWords(
      line.replace(/^[^:]*/, (beginning) => beginning.replace(/-*[—–][-—–]*(?=>>?|[x)])/g, '--')),
      BEFORE_WORDS,
    );
    const [whole, space = '', from = '', arrow = '', sign = '', gap = '', to = '', rest = ''] =
      MESSAGE.exec(repaired) ?? OTHER_MESSAGE.exec(repaired) ?? [];
    if (!whole) return repaired;
    const change = sign.trim();
    if (change === '+') begin(to);
    if (change !== '-' || end(from)) return repaired;
    return (
      space + from + arrow + sign.replace('-', '') + gap + to + rest + repaired.slice(whole.length)
    );
  });
}

// ── Others ───────────────────────────────────────────────────────────────────

/** It looks the same, and Mermaid takes it for a letter. */
const HYPHEN = '\u2011';

const repairStates = (diagram: string): string =>
  inLines(diagram, (line) => {
    if (STATEMENT.test(line)) return line;
    const isAboutStates = /-->|^\s*state\b/.test(line) || /^\s*[\w-]+\s*:/.test(line);
    const beginning = /^[^:]*/.exec(line)![0];
    const words = /"/.test(straighten(beginning));
    const repaired =
      isAboutStates && !words
        ? beginning.replace(/(?<=\w)-(?=\w)/g, HYPHEN)
        : straighten(beginning);
    return encodeWords(repaired + line.slice(beginning.length), /^[^:]*:/);
  });

const RELATION =
  /^(\s*\S.*?(?:--|\.\.)[|o{}]+\s*(?:"[^"]*"|[^\s:"]+)(?::::[\w,-]+)?\s*:(?!:)\s*)(.+?)\s*$/;
/** “CUSTOMER ||--o{ ORDER : places many” needs quotation marks around its words. */
const quoteRelation = (line: string): string => {
  const [, relation, words = ''] = RELATION.exec(line) ?? [];
  return relation && !isQuoted(words) && !/^[\w-]+$/.test(words) ? relation + quote(words) : line;
};

/** Brackets right behind an id, or around everything, are a shape. All others belong to the words. */
const SHAPE_OF_BRANCH =
  /^(\s*[^\s()[\]{}]*)(\(\(|\[|\(|\{\{|\)\)|\))(.*?)(\)\)|\]|\)|\}\}|\(\(|\()(\s*)$/;
const BRACKETS = /[()[\]{}]/g;
const PAIRS: Readonly<Record<string, string>> = {
  '((': '))',
  '[': ']',
  '(': ')',
  '{{': '}}',
  '))': '((',
  ')': '(',
};

/** What a branch or a card has behind its words: its look, or more about it. */
const TAIL = /\s*(?:@\{.*|:::.*)$/;

function repairBranch(line: string): string {
  const tail = TAIL.exec(line)?.[0] ?? '';
  const branch = line.slice(0, line.length - tail.length);
  const [, id = '', open = '', words = '', close, space = ''] = SHAPE_OF_BRANCH.exec(branch) ?? [];
  if (!open || PAIRS[open] !== close) return encode(branch, BRACKETS) + tail;
  return isQuoted(words) ? line : id + open + encode(words, BRACKETS) + close + space + tail;
}

const REPAIRS: Readonly<Record<string, (diagram: string) => string>> = {
  flowchart: repairFlowchart,
  graph: repairFlowchart,
  swimlane: repairFlowchart,
  sequenceDiagram: repairSequence,
  stateDiagram: repairStates,
  classDiagram: (diagram) => inLines(diagram, straightenBeforeText),
  erDiagram: (diagram) => inLines(straighten(diagram), quoteRelation),
  mindmap: (diagram) => inWholeLines(diagram, repairBranch),
  kanban: (diagram) => inWholeLines(diagram, repairBranch),
  pie: straighten,
  packet: straighten,
  gitGraph: straighten,
  xychart: straighten,
  quadrantChart: straighten,
};
