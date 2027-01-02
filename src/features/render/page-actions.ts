import {
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  GlobeLock,
  Lightbulb,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { ListedConcept, RenderPage, RenderPageChange } from '@/contract';
import {
  changeRenderPage,
  deleteRenderPage,
  readRenderPage,
  stopSharingListed,
  useRender,
} from '@/data/render';
import { pathIn } from '@/domain';
import { routes } from '@/navigation';
import { SPACE_NAMES, toRenderPage } from '@/shared/config/space';
import { downloadFile } from '@/shared/lib/download';
import { plural, reasonOf } from '@/shared/lib/format';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { isConcept, isPage, isPublic, linkOf, titleOf, type Item } from './items';

/** Its address, also when it is private and nobody finds anything there. */
export const addressOf = ({ link }: Pick<RenderPage, 'link'>): string =>
  `${useRender.getState().address}/${link}`;

export const addressOfItem = (item: Item): string => addressOf({ link: linkOf(item) });

/** What the user opens in a tab: of a private page, the app has to ask for it first. Of a concept, it is what others see. */
export const hrefOfItem = (item: Item): string =>
  isPublic(item) ? addressOfItem(item) : toRenderPage(linkOf(item));

/** Says it when something has not worked. The list shows again what is true then. With an id, what is said about the same later takes its place. */
export async function attempt(
  failure: string,
  work: Promise<unknown>,
  id?: string,
): Promise<boolean> {
  try {
    await work;
    return true;
  } catch (error) {
    toast({ title: failure, description: reasonOf(error), ...(id && { id }) });
    return false;
  }
}

export async function copyLink(items: readonly Item[]): Promise<void> {
  const isCopied = await attempt(
    'The browser has not allowed to copy it',
    navigator.clipboard.writeText(items.map(addressOfItem).join('\n')),
  );
  if (!isCopied) return;
  const ofPrivate = items.filter((item) => !isPublic(item)).length;
  const them = ofPrivate === items.length ? 'them' : `${ofPrivate} of them`;
  toast({
    id: 'copied',
    title: items.length > 1 ? 'Links copied' : 'Link copied',
    description:
      ofPrivate > 0
        ? `Only you can open ${items.length === 1 ? 'it' : them}, in HaoStudy. For everybody else, make ${ofPrivate === 1 ? 'it' : 'them'} public.`
        : undefined,
  });
}

/** At its own address, so it knows nothing of the window that has opened it. */
export const openItem = (item: Item): void =>
  void window.open(hrefOfItem(item), '_blank', 'noopener');

/** Where he writes it. */
const openInApp = ({ id, workspace }: ListedConcept): void =>
  void window.open(pathIn(workspace, routes.concept(id)), '_blank', 'noopener');

export const changePage = (page: RenderPage, change: RenderPageChange): Promise<boolean> =>
  attempt(`“${page.title}” could not be changed`, changeRenderPage(page, change));

const sayNow = ([item, ...others]: readonly Item[], access: 'public' | 'private'): string =>
  others.length > 0
    ? `${plural(others.length + 1, 'page')} are ${access} now`
    : `“${titleOf(item!)}” is ${access} now`;

/** Several as well. Each of them says itself when that has not worked. */
export async function makePublic(pages: readonly RenderPage[]): Promise<void> {
  const done = await Promise.all(pages.map((page) => changePage(page, { isPublic: true })));
  if (done.includes(false) || pages.length === 0) return;
  const isOne = pages.length === 1;
  toast({
    id: 'access',
    title: sayNow(pages, 'public'),
    description: `Everybody who has ${isOne ? 'the link' : 'a link'} can open ${isOne ? 'it' : 'that page'}, without a password. What somebody ticks there is not remembered.`,
    action: {
      label: isOne ? 'Copy link' : 'Copy links',
      onClick: () => void copyLink(pages.map((page) => ({ ...page, isPublic: true }))),
    },
  });
}

/** A concept leaves the list then, and stays where it is in its workspace. */
export async function makePrivate(items: readonly Item[]): Promise<void> {
  const isOne = items.length === 1;
  const done = await Promise.all(
    items.map((item) =>
      isConcept(item)
        ? attempt(
            `“${titleOf(item)}” is still shared`,
            stopSharingListed(item),
            isOne ? 'access' : undefined,
          )
        : changePage(item, { isPublic: false }),
    ),
  );
  const [first] = items;
  if (done.includes(false) || !first) return;
  const concept = isOne && isConcept(first) ? first : null;
  toast({
    id: 'access',
    title: sayNow(items, 'private'),
    description: concept
      ? `Its link leads nowhere now. It is still in ${SPACE_NAMES[concept.workspace]}, and when you share it there again, the same link works.`
      : `Only you can open ${isOne ? 'it' : 'them'}, in HaoStudy.`,
    action: concept ? { label: 'Open it', onClick: () => openInApp(concept) } : undefined,
  });
}

export async function deletePages(pages: readonly RenderPage[]): Promise<void> {
  const [first] = pages;
  if (!first) return;
  const isOne = pages.length === 1;
  const isSure = await confirm({
    title: isOne ? `Delete “${first.title}” for good?` : `Delete ${pages.length} pages for good?`,
    description: `Nobody can open ${isOne ? 'its link' : 'their links'} any more, and nothing brings ${isOne ? 'it' : 'them'} back, nor what you have ticked there. If you may need ${isOne ? 'it' : 'them'} again, download ${isOne ? 'it' : 'them'} first.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!isSure) return;
  await Promise.all(
    pages.map((page) => attempt(`“${page.title}” could not be deleted`, deleteRenderPage(page))),
  );
}

const download = (page: RenderPage): Promise<boolean> =>
  attempt(
    `“${page.title}” could not be downloaded`,
    readRenderPage(page).then((html) => downloadFile(html, `${page.link}.html`)),
  );

/** What the list does itself, because it needs a place on the screen. */
interface MenuOptions {
  onRename: () => void;
  onChangeLink: () => void;
  onReplace: (page: RenderPage) => void;
}

export const itemMenu = (item: Item, options: MenuOptions): MenuEntry[] =>
  isPage(item) ? pageMenu(item, options) : conceptMenu(item);

/** Everything else about a concept is done in its workspace. */
const conceptMenu = (concept: ListedConcept): MenuEntry[] => [
  { label: 'Open in new tab', icon: ExternalLink, onSelect: () => openItem(concept) },
  {
    label: `Open in ${SPACE_NAMES[concept.workspace]}`,
    icon: Lightbulb,
    onSelect: () => openInApp(concept),
  },
  { label: 'Copy link', icon: Copy, onSelect: () => void copyLink([concept]) },
  { type: 'separator' },
  { label: 'Stop sharing', icon: GlobeLock, onSelect: () => void makePrivate([concept]) },
];

const pageMenu = (
  page: RenderPage,
  { onRename, onChangeLink, onReplace }: MenuOptions,
): MenuEntry[] => [
  { label: 'Open in new tab', icon: ExternalLink, onSelect: () => openItem(page) },
  { label: 'Copy link', icon: Copy, onSelect: () => void copyLink([page]) },
  page.isPublic
    ? { label: 'Make private', icon: GlobeLock, onSelect: () => void makePrivate([page]) }
    : { label: 'Make public', icon: Globe, onSelect: () => void makePublic([page]) },
  { type: 'separator' },
  {
    label: 'Rename',
    icon: Pencil,
    shortcut: SHORTCUTS.tableRename.keys,
    onSelect: onRename,
  },
  { label: 'Change link…', icon: Link2, onSelect: onChangeLink },
  { label: 'Replace HTML…', icon: FileUp, onSelect: () => onReplace(page) },
  { label: 'Download', icon: Download, onSelect: () => void download(page) },
  { type: 'separator' },
  { label: 'Delete…', icon: Trash2, danger: true, onSelect: () => void deletePages([page]) },
];
