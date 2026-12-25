import { dirname, posix } from 'node:path';
import { blocksToHtml, escapeHtml, link } from './document-html.ts';
import { INDEX_PATH } from './build-pages.ts';
import type { Addresses, Item, Page } from './page.ts';

export const STYLE_PATH = 'style.css';

export function pageToHtml(page: Page, addresses: Addresses): string {
  const { path, title, facts, text, blocks, lists } = page;
  const up = (target: string) => posix.relative(dirname(path), target);
  const writeItem = ({ text: content, url }: Item) =>
    url === undefined
      ? escapeHtml(content)
      : link(addresses.resolve(url), url, escapeHtml(content || url));
  const name = escapeHtml(title.trim() || 'Untitled');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${name}</title>
<link rel="stylesheet" href="${up(STYLE_PATH)}">
</head>
<body>
${path === INDEX_PATH ? '' : `<nav><a href="${up(`${INDEX_PATH}.html`)}">All pages</a></nav>`}
<h1>${name}</h1>
${facts
  .filter(({ items }) => items.length > 0)
  .map(
    ({ name: fact, items }) =>
      `<p class="fact"><b>${fact}</b> ${items.map(writeItem).join(', ')}</p>`,
  )
  .join('\n')}
${text ? `<p class="text">${escapeHtml(text)}</p>` : ''}
<main>${blocksToHtml(blocks, addresses)}</main>
${lists
  .filter(({ text: about, items }) => about || items.length > 0)
  .map(
    ({ title: heading, text: about, items }) => `<section><h2>${escapeHtml(heading)}</h2>
${about ? `<p class="text">${escapeHtml(about)}</p>` : ''}
${items.length > 0 ? `<ul>${items.map((item) => `<li>${writeItem(item)}</li>`).join('\n')}</ul>` : ''}</section>`,
  )
  .join('\n')}
</body>
</html>
`;
}
