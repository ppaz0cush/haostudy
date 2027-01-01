import { readFileSync } from 'node:fs';
import type { Id } from '@/domain';
import type { WorkspaceSnapshot } from '@/contract';
import { tell } from '../../command.ts';
import { createAddresses } from './addresses.ts';
import { buildPages } from './build-pages.ts';
import { pageToHtml, STYLE_PATH } from './html.ts';
import { pageToMarkdown } from './markdown.ts';
import type { Addresses, Page } from './page.ts';

const STYLE = readFileSync(new URL('style.css', import.meta.url), 'utf8');

/**
 * Everything that has a text, for reading without the app: once for a browser and once as Markdown. `files` says where
 * the backup has the content of each file.
 */
export function writePages(
  snapshot: WorkspaceSnapshot,
  files: ReadonlyMap<Id, string>,
  about: string,
): { path: string; text: string }[] {
  const pages = buildPages(snapshot, about);
  const write = (ending: 'html' | 'md', toText: (page: Page, addresses: Addresses) => string) => {
    const addressesOf = createAddresses(pages, files, snapshot.drawings, ending);
    return [...pages.values()].map((page) => ({
      path: `${page.path}.${ending}`,
      text: orWithoutDocument(page, (candidate) => toText(candidate, addressesOf(page))),
    }));
  };
  return [
    { path: STYLE_PATH, text: STYLE },
    ...write('html', pageToHtml),
    ...write('md', pageToMarkdown),
  ];
}

/** A document that a newer editor has written in a way of its own must not prevent the backup. */
function orWithoutDocument(page: Page, toText: (page: Page) => string): string {
  try {
    return toText(page);
  } catch (error) {
    tell(`The page of “${page.title}” cannot be written: ${(error as Error).message}`);
    const note = 'The text cannot be shown here. It is complete in data.json.';
    return toText({ ...page, text: [page.text, note].filter(Boolean).join('\n\n'), blocks: [] });
  }
}
