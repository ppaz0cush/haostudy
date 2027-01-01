import type { RenderPage } from '@/contract';
import { freePageLink, nowIso, toPageLink, type Id, type IsoDateTime } from '@/domain';
import { goOn, notePages } from '../activity/notes';
import { ApiError } from '../http/errors';
import type { Editor } from '../shared/edit';
import { isRefusedByGuard } from '../workspaces/workspaces';
import { listPages } from './pages';
import { guardPages, PAGE_STATE, writePage, type PageState } from './state';

/*
 * What an AI or a program with a key does with the pages of Render, because the user has asked it to. It belongs to a job, like everything else that it changes, so he can take it back.
 * Two things are only his, in the app: making a page public or private, and changing the link of one that is public (docs/decisions/0020-render.md).
 */

export const ONLY_HE_PUBLISHES =
  'Nobody but the user decides who can open a page, in the app, in Render. Everything that is new is private';

const LINK_IS_KNOWN =
  'This page is public, and others may have its link, so nobody but the user changes that, in the app, in Render. Everything else about the page can be changed';

/** By its id or its link. */
export async function getPage(db: D1Database, given: string): Promise<RenderPage> {
  const page = (await listPages(db)).find(({ id, link }) => id === given || link === given);
  if (page) return page;
  throw new ApiError(
    'not_found',
    `There is no page "${given}" in Render. GET /render/pages lists all`,
  );
}

const readState = (db: D1Database, id: Id): Promise<string | null> =>
  db
    .prepare(`SELECT ${PAGE_STATE} AS state FROM render_pages p WHERE p.id = ?1`)
    .bind(id)
    .first<string>('state');

/** Stores what has become of a page, together with the note about it, unless somebody has changed it since it was read. */
async function store(
  { db, actor, job }: Editor,
  id: Id,
  before: string | null,
  after: PageState | null,
): Promise<void> {
  const guard = guardPages(db, [[id, before]]);
  const change = writePage(db, id, after);
  const noted = job ? [goOn(db, job, actor), change, notePages(db, job.id, [[id, before]])] : null;
  try {
    await db.batch([guard, ...(noted ?? [change])]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError(
      'changed_meanwhile',
      'This page was changed at the same moment, so nothing was saved. Look at it again (GET /render/pages)',
    );
  }
}

interface NewPage {
  id: Id;
  title: string;
  /** Without one, it is made of the title. */
  link?: string | undefined;
  /** Of its HTML, which is stored already. */
  sha256: string;
  isArchived?: boolean | undefined;
  createdAt?: IsoDateTime | undefined;
}

/** Only the user can open it. When a page with this id is there already, the request has come twice, because its answer was lost. */
export async function addPageFor(
  editor: Editor,
  { id, title, link, sha256, isArchived, createdAt }: NewPage,
): Promise<{ page: RenderPage; isNew: boolean }> {
  const pages = await listPages(editor.db);
  const there = pages.find((page) => page.id === id);
  if (there) return { page: there, isNew: false };
  if (link !== undefined) requireFree(pages, link);
  const now = nowIso();
  const taken = new Set(pages.map((page) => page.link));
  await store(editor, id, null, {
    link: link ?? freePageLink(toPageLink(title) || 'page', taken),
    title,
    sha256,
    archivedAt: isArchived ? now : null,
    createdAt: createdAt ?? now,
  });
  const page = (await listPages(editor.db)).find((one) => one.id === id);
  if (!page) {
    throw new ApiError('inconsistent', 'The HTML has to be stored first: PUT /files/{sha256}');
  }
  return { page, isNew: true };
}

export interface PageChange {
  title?: string | undefined;
  link?: string | undefined;
  isArchived?: boolean | undefined;
  sha256?: string | undefined;
}

/** What is not named stays. `seen` is the HTML that the caller has read: when that is not there any more, nothing happens. */
export async function changePageFor(
  editor: Editor,
  given: string,
  { title, link, isArchived, sha256 }: PageChange,
  seen?: string,
): Promise<RenderPage> {
  const pages = await listPages(editor.db);
  const { id, isPublic } = await getPage(editor.db, given);
  const before = await readState(editor.db, id);
  if (before === null) return getPage(editor.db, id);
  const state = JSON.parse(before) as PageState;
  if (link !== undefined && link !== state.link) {
    if (isPublic) throw new ApiError('refused', LINK_IS_KNOWN);
    requireFree(pages, link);
  }
  if (sha256 !== undefined && sha256 !== state.sha256) requireSeen(state, seen);
  await store(editor, id, before, {
    ...state,
    ...(title !== undefined && { title }),
    ...(link !== undefined && { link }),
    ...(sha256 !== undefined && { sha256 }),
    ...(isArchived !== undefined && {
      archivedAt: isArchived ? (state.archivedAt ?? nowIso()) : null,
    }),
  });
  return getPage(editor.db, id);
}

/** What goes is noted, so the job brings it back, and then it is private. */
export async function removePageFor(editor: Editor, given: string): Promise<RenderPage> {
  const page = await getPage(editor.db, given);
  await store(editor, page.id, await readState(editor.db, page.id), null);
  return page;
}

/** Nobody may replace HTML that the user has put there meanwhile. */
function requireSeen({ sha256 }: PageState, seen: string | undefined): void {
  if (seen === sha256) return;
  throw seen === undefined
    ? new ApiError(
        'version_required',
        'Nothing was changed: to replace the HTML, say which one you have read, so that nothing disappears that the user has put there since. GET /render/pages says it for each page',
      )
    : new ApiError(
        'changed_meanwhile',
        'The HTML of this page is not the one that you have read any more, so nothing was saved. Read it again, and check whether your change still makes sense',
      );
}

function requireFree(pages: readonly RenderPage[], link: string): void {
  const other = pages.find((page) => page.link === link);
  if (!other) return;
  throw new ApiError(
    'link_taken',
    `link: "${link}" is the one of another page already: "${other.title}" (${other.id}). Change that page if the user means it, or choose another link`,
  );
}
