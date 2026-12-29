import { create } from 'zustand';
import { SUBPAGE_SCOPES, type Id, type SubpageScope } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

interface ShellState {
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  peekWidth: number;
  /** The main pages in the sidebar that do not show the pages in them. */
  foldedScopes: readonly SubpageScope[];
  /** Those of the user's pages that show the ones in them. */
  expandedSubpages: readonly Id[];
}

/** Remembered layout of the window. */
export const useShell = createPersistedStore<ShellState>(
  'shell',
  {
    sidebarCollapsed: z.boolean().catch(false),
    sidebarWidth: z.number().catch(UI.sidebar.width),
    peekWidth: z.number().catch(UI.peekPanel.width),
    foldedScopes: z.array(z.enum(SUBPAGE_SCOPES)).catch([]),
    expandedSubpages: z.array(z.string()).catch([]),
  },
  { isShared: true },
);

export const useDialogs = create<{ open: 'palette' | 'shortcuts' | null }>()(() => ({
  open: null,
}));

export const toggleSidebar = (): void =>
  useShell.setState((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));

const withOrWithout = <T>(list: readonly T[], item: T, isIn: boolean): T[] => [
  ...list.filter((other) => other !== item),
  ...(isIn ? [item] : []),
];

/** Shows or folds the pages in a main page. */
export const setScopeExpanded = (scope: SubpageScope, isExpanded: boolean): void =>
  useShell.setState(({ foldedScopes }) => ({
    foldedScopes: withOrWithout(foldedScopes, scope, !isExpanded),
  }));

/** Shows or folds the pages in one that the user has made. */
export const setSubpageExpanded = (id: Id, isExpanded: boolean): void =>
  useShell.setState(({ expandedSubpages }) => ({
    expandedSubpages: withOrWithout(expandedSubpages, id, isExpanded),
  }));
