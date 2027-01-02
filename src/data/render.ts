import { z } from 'zod';
import { create } from 'zustand';
import type {
  ListedConcept,
  NewRenderPage,
  RenderPage,
  RenderPageChange,
  RenderPages,
} from '@/contract';
import { isPageLink } from '@/domain';
import { mapInParallel } from '@/shared/lib/parallel';
import { connection } from './account';
import { RequestError } from './server/connection';
import { checksumOf } from './server/files';
import { createZip, openZip } from './zip';

/**
 * The pages of Render. They are apart from everything else in this folder: they belong to no workspace, and are saved at once instead of waiting in the queue. So
 * Render works without loading the knowledge of the user.
 */
interface RenderState {
  /** Null until they were loaded. */
  pages: readonly RenderPage[] | null;
  /** Those that he has shared, from both workspaces. */
  concepts: readonly ListedConcept[];
  /** Where they are: a page is at `<address>/<link>`. */
  address: string;
}
export const useRender = create<RenderState>()(() => ({
  pages: null,
  concepts: [],
  address: '',
}));

const show = (change: (pages: readonly RenderPage[]) => readonly RenderPage[]): void =>
  useRender.setState(({ pages }) => ({ pages: pages && change(pages) }));
/** Only what it names. Another change of the same page can be on its way, and stays visible. */
const showChange = (id: string, change: Partial<RenderPage>): void =>
  show((pages) => pages.map((page) => (page.id === id ? { ...page, ...change } : page)));

/** How many changes this tab has made. A list that was asked for before the last one may not know it. */
let changes = 0;

export async function loadRenderPages(): Promise<void> {
  const before = changes;
  const answer = await connection.get<RenderPages>('/render/pages');
  if (before === changes) useRender.setState(answer);
  else await loadRenderPages();
}

interface Change<T> {
  /** Called again when the server has it: a list from in between does not know it yet. */
  show: () => void;
  send: () => Promise<T>;
  takeBack: () => void;
}

/** Shows a change before the server has it, and takes it back when that does not work. */
async function save<T>({ show: showIt, send, takeBack }: Change<T>): Promise<T> {
  changes++;
  showIt();
  try {
    const answer = await send();
    changes++;
    showIt();
    return answer;
  } catch (error) {
    changes++;
    takeBack();
    // Another tab may have been faster, and then this one shows something that is outdated.
    void loadRenderPages().catch(() => {});
    throw error;
  }
}

export async function changeRenderPage(
  page: RenderPage,
  change: RenderPageChange,
): Promise<RenderPage> {
  const { id, title, link, sha256, isPublic } = page;
  const before = { title, link, sha256, isPublic };
  const changed = Object.keys(change) as (keyof RenderPageChange)[];
  const saved = await save({
    show: () => showChange(id, change),
    send: () => connection.send<RenderPage>('PATCH', `/render/pages/${id}`, change),
    takeBack: () =>
      showChange(id, Object.fromEntries(changed.map((field) => [field, before[field]]))),
  });
  showChange(id, { size: saved.size, updatedAt: saved.updatedAt });
  return saved;
}

/** Where this browser can open a page, such as "kafka#ack", also when it is private. What follows the link goes along. */
export async function findRenderPage(page: string): Promise<string> {
  // Only its path counts: nothing in the address of this page can lead to another website.
  const asked = new URL(`/${page}`, window.location.origin);
  const link = asked.pathname
    .slice(1)
    .toLowerCase()
    .replace(/\.html?$/, '');
  // Such as a link that somebody has cut off.
  if (!isPageLink(link)) throw new RequestError('not_found', 'There is no page with this link');
  const { url } = await connection.send<{ url: string }>('POST', '/render/open', { link });
  const found = new URL(url);
  for (const [name, value] of asked.searchParams) found.searchParams.append(name, value);
  found.hash = asked.hash;
  return found.href;
}

/** For good. */
export async function deleteRenderPage(page: RenderPage): Promise<void> {
  const without = (pages: readonly RenderPage[]) => pages.filter(({ id }) => id !== page.id);
  await save({
    show: () => show(without),
    send: () => connection.send('DELETE', `/render/pages/${page.id}`),
    takeBack: () => show((pages) => [page, ...without(pages)]),
  });
}

/** It is private from then on, and only its own page can share it again. */
export async function stopSharingListed(concept: ListedConcept): Promise<void> {
  const showWith = (...those: ListedConcept[]) =>
    useRender.setState(({ concepts }) => ({
      concepts: [...those, ...concepts.filter(({ id }) => id !== concept.id)],
    }));
  await save({
    show: () => showWith(),
    send: () => connection.send('DELETE', `/sharing/${concept.id}`),
    takeBack: () => showWith(concept),
  });
}

async function store(html: Blob): Promise<string> {
  const sha256 = await checksumOf(html);
  await connection.putFile(`/files/${sha256}`, html);
  return sha256;
}

/** Only he can open it. With the same id, it can be tried again when the answer was lost. */
export async function addRenderPage(
  html: Blob,
  details: Omit<NewRenderPage, 'sha256'>,
): Promise<RenderPage> {
  const sha256 = await store(html);
  const page = await connection.send<RenderPage>('POST', '/render/pages', { ...details, sha256 });
  changes++;
  show((pages) => [page, ...pages.filter(({ id }) => id !== page.id)]);
  return page;
}

export const replaceRenderPage = async (page: RenderPage, html: Blob): Promise<RenderPage> =>
  changeRenderPage(page, { sha256: await store(html) });

/** Whether another tab was faster: another page has the link now, or the page is gone. The same request would never work. */
export const isOutdated = (error: unknown): boolean =>
  error instanceof RequestError && ['link_taken', 'not_found'].includes(error.code);

/** The HTML as a file. The server never sends it as a page to this address, where it could do whatever the user can. */
export const readRenderPage = ({ sha256 }: RenderPage): Promise<Blob> =>
  connection.getFile(`/backup/files/${sha256}`);

/** A page as it is in an archive. */
export interface ArchivedPage {
  /** Without its folder. */
  file: string;
  html: Blob;
  title?: string | undefined;
  createdAt?: string | undefined;
}

const LIST = 'pages.json';
/** The site from before Render has made the same list, so what was downloaded there can be added here. */
const listSchema = z.array(
  z.object({
    file: z.string(),
    title: z.string().optional().catch(undefined),
    createdAt: z.iso.datetime().optional().catch(undefined),
  }),
);

/** All pages in one file, which `readRenderArchive` can read again. */
export async function createRenderArchive(pages: readonly RenderPage[]): Promise<Blob> {
  const list = pages.map(({ link, title, createdAt }) => ({
    file: `${link}.html`,
    title,
    createdAt,
  }));
  const contents = await mapInParallel(pages, 4, readRenderPage);
  const { file, skipped } = await createZip([
    { path: LIST, content: new Blob([JSON.stringify(list, null, 2)]) },
    ...contents.map((content, index) => ({ path: list[index]!.file, content, compress: true })),
  ]);
  if (skipped.length > 0) throw new Error(`${skipped.join(', ')} could not be read`);
  return file;
}

/** The pages in an archive, whoever has made it. */
export async function readRenderArchive(archive: Blob): Promise<ArchivedPage[]> {
  const entries = await openZip(archive);
  const text = await (await entries.get(LIST)?.())?.text();
  const known = listSchema.safeParse(text ? JSON.parse(text) : []).data ?? [];
  const pages: ArchivedPage[] = [];
  for (const [path, read] of entries) {
    // macOS adds a second file to each, which only describes it.
    if (!/\.html?$/i.test(path) || path.startsWith('__MACOSX/')) continue;
    const { title, createdAt } = known.find(({ file }) => file === path) ?? {};
    pages.push({ file: path.split('/').at(-1)!, html: await read(), title, createdAt });
  }
  return pages;
}
