import { create } from 'zustand';
import { UI } from '@/shared/config/ui-config';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

interface ShellState {
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  peekWidth: number;
  topicsExpanded: boolean;
  boardsExpanded: boolean;
}

/** Remembered layout of the window. */
export const useShell = createPersistedStore<ShellState>('shell', {
  sidebarCollapsed: z.boolean().catch(false),
  sidebarWidth: z.number().catch(UI.sidebar.width),
  peekWidth: z.number().catch(UI.peekPanel.width),
  topicsExpanded: z.boolean().catch(true),
  boardsExpanded: z.boolean().catch(true),
});

export const useDialogs = create<{ open: 'palette' | 'shortcuts' | null }>()(() => ({
  open: null,
}));

export const toggleSidebar = (): void =>
  useShell.setState((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));
