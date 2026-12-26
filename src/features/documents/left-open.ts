import type { Id } from '@/domain';

/** Where the editor remembers what is open. A text looks the same wherever the user meets it again. */
const placeOf = (id: Id) => `toggle-${id}`;

export const isLeftOpen = (id: Id): boolean => localStorage.getItem(placeOf(id)) === 'true';

export const leaveOpen = (id: Id, isOpen: boolean): void =>
  localStorage.setItem(placeOf(id), String(isOpen));
