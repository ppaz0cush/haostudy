import { expect, it } from 'vitest';
import { createZip } from '@/data/zip';
import { isWholePage, readPages } from './read-pages';

const page = (title: string) => `<!doctype html><title>${title}</title>`;

/** What becomes of files: their title and link, or why they are none. */
async function read(files: Readonly<Record<string, string | Blob>>) {
  const list = Object.entries(files).map(([name, content]) => new File([content], name));
  const { drafts, problems } = await readPages(list);
  return { pages: drafts.map(({ title, link }) => [title, link]), problems, drafts };
}

it('takes the title from the page and the link from the file', async () => {
  const { pages } = await read({
    'kafka-ack.html': page('  How Kafka\n ACK works '),
    // Windows and browsers do this to a file that is there already.
    'kafka-ack (2).HTML': page('A new version'),
    'Đồng bộ dữ liệu.htm': '<p>without a title</p>',
    // Every other AI calls its file like this.
    'index.html': page('Bộ nhớ đệm 🎯'),
    '🎯.html': page('🎯'),
    '': '<h1>copied</h1>',
  });
  expect(pages).toEqual([
    ['How Kafka ACK works', 'kafka-ack'],
    ['A new version', 'kafka-ack'],
    ['Đồng bộ dữ liệu', 'dong-bo-du-lieu'],
    ['Bộ nhớ đệm 🎯', 'bo-nho-dem'],
    ['🎯', 'page'],
    ['Untitled page', 'untitled-page'],
  ]);
});

it('never cuts a title in the middle of an emoji, and stores the page as it is', async () => {
  const html = page(`${'k'.repeat(999)}🎯`);
  const [draft] = (await read({ 'long.html': html })).drafts;
  expect(draft!.title).toHaveLength(1000);
  expect(draft!.title.isWellFormed()).toBe(true);
  expect(await draft!.html.text()).toBe(html);
});

it('says what is no page, and goes on with the others', async () => {
  const zip = await createZip([{ path: 'notes.txt', content: new Blob(['x']) }]);
  const { pages, problems } = await read({
    'notes.txt': 'x',
    'empty.html': '',
    'nothing.zip': zip.file,
    'broken.zip': 'x',
    'good.html': page('Good'),
  });
  expect(pages).toEqual([['Good', 'good']]);
  expect(problems).toEqual([
    expect.stringContaining('“notes.txt”: Only .html files'),
    expect.stringContaining('“empty.html”: It is empty'),
    expect.stringContaining('“nothing.zip”: There is no .html file in it'),
    expect.stringContaining('“broken.zip”: '),
  ]);
});

it('reads what the site from before Render has packed, with its titles, dates and archive', async () => {
  const at = '2026-07-10T08:00:00.000Z';
  const list = [
    { file: 'kafka.html', title: 'How Kafka ACK Works', status: 'active', createdAt: at },
    { file: 'old.html', title: 'Old', status: 'archived', createdAt: 'yesterday' },
  ];
  const { file } = await createZip(
    Object.entries({
      'pages.json': JSON.stringify(list),
      'kafka.html': page('Another title'),
      'old.html': page('Old'),
      'folder/new.html': page('New'),
      '__MACOSX/._kafka.html': 'about the file',
    }).map(([path, text]) => ({ path, content: new Blob([text]) })),
  );
  const { drafts } = await read({ 'study-pages.zip': file });
  expect(drafts).toMatchObject([
    { title: 'How Kafka ACK Works', link: 'kafka', isArchived: false, createdAt: at },
    { title: 'Old', link: 'old', isArchived: true, createdAt: undefined },
    { title: 'New', link: 'new', isArchived: false },
  ]);
});

it.each([
  ['<!doctype html><p>', true],
  ['\uFEFF\n <!-- made by\n an AI -->\n<!DOCTYPE HTML PUBLIC "x">', true],
  ['<HTML lang="vi">', true],
  ['<html>', true],
  ['A note about <!doctype html>', false],
  ['<p>a part of a page</p>', false],
  ['<htmlx>', false],
  ['<!-- <html> -->', false],
  ['<!-- one --> <html> -->', true],
  ['', false],
])('knows whether %j is a whole page', (text, expected) => {
  expect(isWholePage(text)).toBe(expected);
});

it('knows it at once, also after hundreds of comments', () => {
  const comments = '<!-- a part -->\n'.repeat(500);
  const start = performance.now();
  expect(isWholePage(`${comments}<p>`)).toBe(false);
  expect(isWholePage(`${comments}<html>`)).toBe(true);
  expect(performance.now() - start).toBeLessThan(1000);
});
