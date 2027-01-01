import { Bot, Folder, Settings, Trash2, type LucideIcon } from 'lucide-react';
import { routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';

export interface AppPage {
  path: string;
  label: string;
  /** What it is called in the command palette. */
  command: string;
  icon: LucideIcon;
  shortcut?: string;
}

/** The folders of the user. The sidebar shows them by itself (`features/tables`), unless it is collapsed. */
export const FOLDERS: AppPage = {
  path: routes.start,
  label: 'Folders',
  command: 'Go to the last folder',
  icon: Folder,
};

/** At the bottom of the sidebar, as icons. */
export const OTHER_PAGES: readonly AppPage[] = [
  { path: routes.aiActivity(), label: 'AI activity', command: 'Open AI activity', icon: Bot },
  { path: routes.trash, label: 'Trash', command: 'Open trash', icon: Trash2 },
  {
    path: routes.settings(),
    label: 'Settings',
    command: 'Open settings',
    icon: Settings,
    shortcut: SHORTCUTS.goSettings.keys,
  },
];
