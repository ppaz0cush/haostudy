import { CALLOUT_KINDS, isCertainlyMermaid, MERMAID_BLOCK, type CalloutKind } from '@/domain';
import { CALLOUT_LOOK } from './callout-look';
import { resolveLanguage } from './highlight';

/**
 * Websites build boxes, folded parts and code out of elements that say nothing to the editor. This writes them in the way
 * that it understands: `<aside data-callout>`, `<details>`, `<pre><code class="language-…">`, and the block of a diagram. Everything else stays.
 * `missing` counts the folded parts whose text the website has kept for itself, because they were closed.
 */
export function translateHtml(html: string): { html: string; missing: number } {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('pre').forEach(translateCode);
  body.querySelectorAll('.katex').forEach(translateFormula);
  const missing = [...body.querySelectorAll('[role="region"][data-state]')]
    .map((region) => translateFold(region))
    .filter((isMissing) => isMissing).length;
  body.querySelectorAll('svg, script, style, button').forEach(removeControl);
  body.querySelectorAll('img').forEach(translateSmallImage);
  // Headings that link to themselves. The address leads nowhere here.
  body.querySelectorAll('a[href^="#"]').forEach((link) => link.replaceWith(...link.childNodes));
  // From the inside to the outside, so that a box within a box is ready when its parent moves its content.
  [...body.querySelectorAll(BOX)].toReversed().forEach(translateBox);
  return { html: body.innerHTML, missing };
}

/** Classes of GitHub, Hello Interview, Docusaurus, MkDocs, Starlight and many others. */
const BOX =
  '.markdown-alert, .callout, .admonition, .theme-admonition, .starlight-aside, [role="note"], aside[data-callout]';

function translateBox(box: Element): void {
  const kind = kindOf(box);
  const label = CALLOUT_LOOK[kind].label.toLowerCase();
  const title = box.querySelector('[class*="title"], [class*="heading"]');
  // The icon and the color say it already. A title with words of its own stays.
  if (title && [kind, label].includes(title.textContent.trim().toLowerCase())) title.remove();
  const aside = box.ownerDocument.createElement('aside');
  aside.dataset.callout = kind;
  aside.append(...contentOf(box));
  beginWithParagraph(aside);
  box.replaceWith(aside);
}

function kindOf(box: Element): CalloutKind {
  const written = `${box.getAttribute('data-callout') ?? ''} ${box.className}`.toLowerCase();
  const words = written.split(/[^a-z]+/);
  return (
    CALLOUT_KINDS.find((kind) => words.includes(kind)) ??
    CALLOUT_KINDS.find((kind) =>
      CALLOUT_LOOK[kind].otherNames.some((name) => words.includes(name)),
    ) ??
    'note'
  );
}

/** Without the elements around everything, which are there for the design only. */
function contentOf(element: Element): ChildNode[] {
  const parts = [...element.childNodes].filter((node) => !isEmpty(node));
  const [only] = parts;
  return parts.length === 1 && only instanceof HTMLElement && isWrapper(only)
    ? contentOf(only)
    : parts;
}

const BLOCKS =
  'address, article, aside, blockquote, details, div, dl, figure, h1, h2, h3, h4, h5, h6, hr, ol, p, pre, section, table, ul';
const isBlock = (node: Node): boolean => node instanceof Element && node.matches(BLOCKS);
const isWrapper = (element: HTMLElement): boolean =>
  element.matches('div, section, article') && element.querySelector(BLOCKS) !== null;
const isEmpty = (node: Node): boolean =>
  !node.textContent?.trim() &&
  !(node instanceof Element && (node.matches('img, hr') || node.querySelector('img, hr, table')));

/** The text of a callout is its first paragraph, which many websites write without an element for it. */
function beginWithParagraph(aside: HTMLElement): void {
  const [first] = aside.childNodes;
  if (!first) return;
  const paragraph = aside.ownerDocument.createElement('p');
  if (first instanceof HTMLDivElement && !first.querySelector(BLOCKS)) {
    paragraph.append(...first.childNodes);
    first.replaceWith(paragraph);
  } else if (!isBlock(first)) {
    const nodes = [...aside.childNodes];
    const end = nodes.findIndex(isBlock);
    paragraph.append(...(end < 0 ? nodes : nodes.slice(0, end)));
    aside.prepend(paragraph);
  }
}

/** What the solutions of Hello Interview are called. Their titles cannot be selected, and only the color is copied. */
const TITLES_BY_COLOR: readonly [string, string][] = [
  ['bg-error', 'Bad Solution'],
  ['bg-warning', 'Good Solution'],
  ['bg-success', 'Great Solution'],
];

/** The accordion of Radix, which many websites use. Returns whether its text is missing. */
function translateFold(region: Element): boolean {
  const part = region.parentElement;
  const heading = region.previousElementSibling;
  if (!part || !heading?.matches('h1, h2, h3, h4, h5, h6, button')) return false;
  const color = part.closest('[class*="bg-error"], [class*="bg-warning"], [class*="bg-success"]');
  const title =
    heading.textContent.trim() ||
    TITLES_BY_COLOR.find(([name]) => color?.className.includes(name))?.[1] ||
    'Details';
  const details = region.ownerDocument.createElement('details');
  const summary = region.ownerDocument.createElement('summary');
  summary.textContent = title;
  const content = contentOf(region);
  details.append(summary, ...content);
  part.replaceWith(details);
  return content.length === 0;
}

/** Buttons such as "Copy" are not part of the text. A picture that can be opened is. */
function removeControl(control: Element): void {
  if (control.matches('button') && control.closest('h1, h2, h3, h4, h5, h6, summary')) {
    control.replaceWith(...control.childNodes);
    return;
  }
  const pictures = control.matches('button') ? control.querySelectorAll('img') : [];
  control.replaceWith(...pictures);
}

const LARGEST_ICON = 24;

/** Emojis and logos within the text are pictures on some websites. Here they would become a block of their own. */
function translateSmallImage(image: HTMLImageElement): void {
  const width = Number.parseInt(image.getAttribute('width') ?? '', 10);
  if (width <= LARGEST_ICON) image.replaceWith(image.alt);
}

/** Formulas are there twice, for the eye and for screen readers. What the author wrote is what can be edited. */
function translateFormula(formula: Element): void {
  const source = formula.querySelector('annotation')?.textContent.trim();
  if (source) formula.replaceWith(source);
}

function translateCode(pre: HTMLPreElement): void {
  const inner = pre.querySelectorAll('code');
  const source = inner.length === 1 ? inner[0]! : pre;
  const language = languageOf(pre, source);
  if (source === pre) pre.querySelectorAll('button').forEach((button) => button.remove());
  source.querySelectorAll('br').forEach((line) => line.replaceWith('\n'));
  const words = source.textContent.replace(/\n$/, '');
  if (language === MERMAID_BLOCK || isCertainlyMermaid(words)) {
    const diagram = pre.ownerDocument.createElement('div');
    diagram.dataset.contentType = MERMAID_BLOCK;
    diagram.dataset.code = words;
    pre.replaceWith(diagram);
    return;
  }
  const code = pre.ownerDocument.createElement('code');
  code.className = `language-${language}`;
  code.textContent = words;
  pre.replaceChildren(code);
}

/** GitHub names some languages after their grammar. */
const GRAMMAR_NAMES: Readonly<Record<string, string>> = { shell: 'bash', viml: 'text' };

/** The language is written at the code, around it, or in a line above it, depending on the website. */
function languageOf(pre: HTMLPreElement, code: Element): string {
  const around = [code, pre, pre.parentElement, pre.parentElement?.parentElement];
  const names = [...around, pre.closest('[data-code-language]')].flatMap((element) => {
    if (!element) return [];
    const { codeLanguage, language, lang } = (element as HTMLElement).dataset;
    const [, name] =
      /(?:^|\s)(?:language-|lang-|highlight-source-|highlight-text-)([\w+#-]+)/.exec(
        element.className,
      ) ?? [];
    return [name, codeLanguage, language, lang];
  });
  const header = code === pre ? '' : pre.textContent.replace(code.textContent, '');
  const above = pre.previousElementSibling?.textContent ?? '';
  for (const name of [...names, ...header.trim().split(/\s+/, 1), above.trim()]) {
    if (name?.toLowerCase() === MERMAID_BLOCK) return MERMAID_BLOCK;
    const known = name && resolveLanguage(GRAMMAR_NAMES[name] ?? name);
    if (known && known !== 'text') return known;
  }
  return 'text';
}
