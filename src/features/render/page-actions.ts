import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Globe,
  GlobeLock,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { RenderPage, RenderPageChange } from '@/contract';
import { changeRenderPage, deleteRenderPage, readRenderPage, useRender } from '@/data/render';
import { toRenderPage } from '@/shared/config/space';
import { downloadFile } from '@/shared/lib/download';
import { plural, reasonOf } from '@/shared/lib/format';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

/** Its address, also when it is private and nobody finds anything there. */
export const addressOf = ({ link }: Pick<RenderPage, 'link'>): string =>
  `${useRender.getState().address}/${link}`;

/** What the user opens in a tab: of a private page, the app has to ask for it first. */
export const hrefOfPage = (page: RenderPage): string =>
  page.isPublic ? addressOf(page) : toRenderPage(page.link);

/** Says it when something has not worked. The list shows again what is true then. */
export async function attempt(failure: string, work: Promise<unknown>): Promise<boolean> {
  try {
    await work;
    return true;
  } catch (error) {
    toast({ title: failure, description: reasonOf(error) });
    return false;
  }
}

export async function copyLink(pages: readonly RenderPage[]): Promise<void> {
  const isCopied = await attempt(
    'The browser has not allowed to copy it',
    navigator.clipboard.writeText(pages.map(addressOf).join('\n')),
  );
  if (!isCopied) return;
  const ofPrivate = pages.filter(({ isPublic }) => !isPublic).length;
  const them = ofPrivate === pages.length ? 'them' : `${ofPrivate} of them`;
  toast({
    id: 'copied',
    title: pages.length > 1 ? 'Links copied' : 'Link copied',
    description:
      ofPrivate > 0
        ? `Only you can open ${pages.length === 1 ? 'it' : them}, in HaoStudy. For everybody else, make ${ofPrivate === 1 ? 'it' : 'them'} public.`
        : undefined,
  });
}

/** At its own address, so it knows nothing of the window that has opened it. */
export const openPage = (page: RenderPage): void =>
  void window.open(hrefOfPage(page), '_blank', 'noopener');

export const changePage = (page: RenderPage, change: RenderPageChange): Promise<boolean> =>
  attempt(`“${page.title}” could not be changed`, changeRenderPage(page, change));

const sayPages = ([page, ...others]: readonly RenderPage[]): string =>
  others.length > 0 ? plural(others.length + 1, 'page') : `“${page!.title}”`;

/** Several as well. Each of them says itself when that has not worked. */
export async function setPublic(pages: readonly RenderPage[], isPublic: boolean): Promise<void> {
  const changed = pages.filter((page) => page.isPublic !== isPublic);
  const done = await Promise.all(changed.map((page) => changePage(page, { isPublic })));
  if (done.includes(false) || changed.length === 0) return;
  const isOne = changed.length === 1;
  toast({
    id: 'access',
    title: `${sayPages(changed)} ${isOne ? 'is' : 'are'} ${isPublic ? 'public' : 'private'} now`,
    ...(isPublic
      ? {
          description: `Everybody who has ${isOne ? 'the link' : 'a link'} can open ${isOne ? 'it' : 'that page'}, without a password. What somebody ticks there is not remembered.`,
          action: {
            label: isOne ? 'Copy link' : 'Copy links',
            onClick: () => void copyLink(changed.map((page) => ({ ...page, isPublic }))),
          },
        }
      : { description: `Only you can open ${isOne ? 'it' : 'them'}, in HaoStudy.` }),
  });
}

export async function setArchived(
  pages: readonly RenderPage[],
  isArchived: boolean,
): Promise<void> {
  const done = await Promise.all(pages.map((page) => changePage(page, { isArchived })));
  if (done.includes(false)) return;
  const isPublic = pages.some((page) => page.isPublic);
  toast({
    id: 'archived',
    title: `${isArchived ? 'Archived' : 'Restored'} ${sayPages(pages)}`,
    description:
      isArchived && isPublic
        ? 'What is public stays public, for everybody who has the link.'
        : undefined,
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
  onReplace: () => void;
}

export const pageMenu = (
  page: RenderPage,
  { onRename, onChangeLink, onReplace }: MenuOptions,
): MenuEntry[] => [
  { label: 'Open in new tab', icon: ExternalLink, onSelect: () => openPage(page) },
  { label: 'Copy link', icon: Copy, onSelect: () => void copyLink([page]) },
  page.isPublic
    ? { label: 'Make private', icon: GlobeLock, onSelect: () => void setPublic([page], false) }
    : { label: 'Make public', icon: Globe, onSelect: () => void setPublic([page], true) },
  { type: 'separator' },
  {
    label: 'Rename',
    icon: Pencil,
    shortcut: SHORTCUTS.tableRename.keys,
    onSelect: onRename,
  },
  { label: 'Change link…', icon: Link2, onSelect: onChangeLink },
  { label: 'Replace HTML…', icon: FileUp, onSelect: onReplace },
  { label: 'Download', icon: Download, onSelect: () => void download(page) },
  { type: 'separator' },
  page.isArchived
    ? {
        label: 'Restore',
        icon: ArchiveRestore,
        onSelect: () => void setArchived([page], false),
      }
    : { label: 'Archive', icon: Archive, onSelect: () => void setArchived([page], true) },
  { label: 'Delete…', icon: Trash2, danger: true, onSelect: () => void deletePages([page]) },
];
