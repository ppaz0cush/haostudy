import { pathIn, type Id, type Space } from '@/domain';

/** Where the app shows something in each of its workspaces, see `routes` in src/navigation. A test compares both (src/app/ai-pages.test.tsx). */
export const PATHS = {
  concept: (id: Id) => `/concepts/${id}`,
  /** One of the drawings on its page, in full. */
  drawing: (conceptId: Id, id: Id) =>
    `/concepts/${conceptId}?${String(new URLSearchParams({ drawing: id }))}`,
  folder: (id: Id) => `/folders/${id}`,
  /** A tab of its folder. */
  tableView: ({ folderId, id }: { folderId: Id; id: Id }) =>
    `/folders/${folderId}?${String(new URLSearchParams({ view: id }))}`,
  /** These have no page of their own, only a place in a list of the settings. */
  topic: () => '/settings/topics',
  field: () => '/settings/fields',
  lineKind: () => '/settings/relationships',
  trash: '/trash',
  /** The file itself. It has no page. */
  file: (id: Id) => `/api/v1/files/${id}/content`,
} as const;

/** The address that an answer has for something in the workspace that a tool is about. The user can open it, and an AI can send it back. */
export const urlOf = ({ origin, space }: { origin: string; space: Space }, path: string): string =>
  origin + pathIn(space, path);

/** What opens a page of Render for the user, also a private one: as `toRenderPage` in the app. */
const OPEN_IN_RENDER = '/render#open=';
export const addressOfRenderPage = (origin: string, link: string): string =>
  origin + OPEN_IN_RENDER + encodeURIComponent(link);

/** The id or the link of a page, of what somebody has copied: one of them, its own address, or the one in the app. */
export function renderPageAt(given: string): string {
  const url = given.includes('/') ? URL.parse(given, 'http://localhost') : null;
  if (!url) return given;
  const [, inApp] = url.href.split(OPEN_IN_RENDER);
  const link = decodeURIComponent(inApp ?? url.pathname.slice(1));
  return link.replace(/#.*$/, '').replace(/\.html?$/, '');
}
