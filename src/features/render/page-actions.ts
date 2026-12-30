import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { RenderPage, RenderPageChange } from '@/contract';
import { changeRenderPage, deleteRenderPage, readRenderPage, useRender } from '@/data/render';
import { downloadFile } from '@/shared/lib/download';
import { plural, reasonOf } from '@/shared/lib/format';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

/** The address that everybody can open. */
export const addressOf = ({ link }: Pick<RenderPage, 'link'>): string =>
  `${useRender.getState().address}/${link}`;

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
  if (isCopied) toast({ id: 'copied', title: pages.length > 1 ? 'Links copied' : 'Link copied' });
}

/** At its own address, so it knows nothing of the window that has opened it. */
export const openPage = (page: RenderPage): void =>
  void window.open(addressOf(page), '_blank', 'noopener');

export const changePage = (page: RenderPage, change: RenderPageChange): Promise<boolean> =>
  attempt(`“${page.title}” could not be changed`, changeRenderPage(page, change));

export async function setArchived(
  pages: readonly RenderPage[],
  isArchived: boolean,
): Promise<void> {
  const done = await Promise.all(pages.map((page) => changePage(page, { isArchived })));
  if (done.includes(false)) return;
  const what = pages.length === 1 ? `“${pages[0]!.title}”` : plural(pages.length, 'page');
  toast({
    id: 'archived',
    title: `${isArchived ? 'Archived' : 'Restored'} ${what}`,
    description: isArchived ? 'Everybody who has the link can still open it.' : undefined,
  });
}

export async function deletePages(pages: readonly RenderPage[]): Promise<void> {
  const [first] = pages;
  if (!first) return;
  const isOne = pages.length === 1;
  const isSure = await confirm({
    title: isOne ? `Delete “${first.title}” for good?` : `Delete ${pages.length} pages for good?`,
    description: `Nobody can open ${isOne ? 'its link' : 'their links'} any more, and nothing brings ${isOne ? 'it' : 'them'} back. If you may need ${isOne ? 'it' : 'them'} again, download ${isOne ? 'it' : 'them'} first.`,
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
