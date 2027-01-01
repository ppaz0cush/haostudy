import { create } from 'zustand';
import type { NumberedName } from '@/domain';

/** Concepts that could not be called as it was wanted, until somebody has told the user (`NumberedNames` in the app shell). */
export const useNumberedNames = create<{ names: readonly NumberedName[] }>()(() => ({ names: [] }));

export function tellNumbered(numbered: readonly NumberedName[]): void {
  if (numbered.length === 0) return;
  useNumberedNames.setState(({ names }) => ({ names: [...names, ...numbered] }));
}

export function takeNumberedNames(): readonly NumberedName[] {
  const { names } = useNumberedNames.getState();
  if (names.length > 0) useNumberedNames.setState({ names: [] });
  return names;
}
