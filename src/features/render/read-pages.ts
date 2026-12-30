import { readRenderArchive, type ArchivedPage } from '@/data/render';
import { toPageLink } from '@/domain';
import { reasonOf } from '@/shared/lib/format';

/** HTML that is about to become a page. */
export interface PageDraft {
  html: Blob;
  title: string;
  /** What it would like to have. Another page may have it already. */
  link: string;
  isArchived: boolean;
  /** Only for one that has existed elsewhere before. */
  createdAt?: string | undefined;
}

/** Whether a text is a whole page. Whatever else somebody has copied, such as a note, must not become public by accident. */
export const isWholePage = (text: string): boolean =>
  /^\uFEFF?\s*(?:<!--(?:(?!-->).)*-->\s*)*<(!doctype\s+html|html)[\s>]/is.test(text);

/** What a browser adds to the name of a file that is there already: "kafka (1).html" is a new version of "kafka.html". */
const COPY = / ?\(\d+\)$/;
/** Enough to find the title, also when the page contains 20 MB of images. */
const BEGINNING = 200_000;

async function toDraft({ file, html, ...known }: ArchivedPage): Promise<PageDraft> {
  if (html.size === 0) throw new Error('It is empty');
  const beginning = await html.slice(0, BEGINNING).text();
  // Runs no script and loads nothing.
  const written = new DOMParser().parseFromString(beginning, 'text/html').title.trim();
  const name = file.replace(/\.html?$/i, '').replace(COPY, '');
  const wholeTitle = known.title?.trim() || written || name.trim() || 'Untitled page';
  // An emoji at the end can be cut in half.
  const title = wholeTitle.slice(0, 1000).toWellFormed();
  // Every other AI calls its file "index.html".
  const link = toPageLink(name === 'index' ? '' : name) || toPageLink(title) || 'page';
  return { html, title, link, isArchived: known.isArchived ?? false, createdAt: known.createdAt };
}

async function pagesIn(file: File): Promise<ArchivedPage[]> {
  if (/\.zip$/i.test(file.name)) {
    const pages = await readRenderArchive(file);
    if (pages.length === 0) throw new Error('There is no .html file in it');
    return pages;
  }
  if (file.name && !/\.html?$/i.test(file.name)) throw new Error('Only .html files can be added');
  // Read now, so that it does not matter when the file changes on the disk.
  return [{ file: file.name, html: new Blob([await file.arrayBuffer()], { type: 'text/html' }) }];
}

/** Files with HTML, archives with several of them, or a text without a name. Says which of them are no pages, and why. */
export async function readPages(
  files: readonly File[],
): Promise<{ drafts: PageDraft[]; problems: string[] }> {
  const drafts: PageDraft[] = [];
  const problems: string[] = [];
  for (const file of files) {
    try {
      for (const page of await pagesIn(file)) drafts.push(await toDraft(page));
    } catch (error) {
      problems.push(file.name ? `“${file.name}”: ${reasonOf(error)}` : reasonOf(error));
    }
  }
  return { drafts, problems };
}
