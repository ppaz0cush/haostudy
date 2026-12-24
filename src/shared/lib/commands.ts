import type { LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { create } from 'zustand';

export interface Command {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Keys as written in SHORTCUTS; display only. */
  shortcut?: string;
  /** Additional search terms. */
  keywords?: string;
  run: () => void;
}

export const useCommandRegistry = create<{ pages: readonly (readonly Command[])[] }>()(() => ({
  pages: [],
}));

/** Offers commands in the command palette while the calling component is mounted. */
export function usePageCommands(commands: readonly Command[]): void {
  useEffect(() => {
    useCommandRegistry.setState(({ pages }) => ({ pages: [commands, ...pages] }));
    return () =>
      useCommandRegistry.setState(({ pages }) => ({
        pages: pages.filter((page) => page !== commands),
      }));
  }, [commands]);
}
