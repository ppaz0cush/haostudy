import { create } from 'zustand';
import { UI } from '@/shared/config/ui-config';
import { createPersistedStore } from '@/shared/lib/persisted-store';

interface ShellState {
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  peekWidth: number;
  topicsExpanded: boolean;
  boardsExpanded: boolean;
}

/** Remembered layout of the window. */
export const useShell = createPersistedStore<ShellState>('shell', {
  sidebarCollapsed: false,
  sidebarWidth: UI.sidebar.width,
  peekWidth: UI.peekPanel.width,
  topicsExpanded: true,
  boardsExpanded: true,
});

export const useDialogs = create<{ open: 'palette' | 'shortcuts' | null }>()(() => ({
  open: null,
}));

export const toggleSidebar = (): void =>
  useShell.setState((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));
