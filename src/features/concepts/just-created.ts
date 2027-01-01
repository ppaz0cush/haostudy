import type { Id } from '@/domain';

let justCreated: Id | null = null;

/** Right before it is opened: who has just named a concept goes on typing in its text. */
export const noteJustCreated = (id: Id): void => {
  justCreated = id;
};

export const isJustCreated = (id: Id): boolean => id === justCreated;

/** Only once: who comes back later, for example with the arrow keys in the table, keeps the keyboard. */
export const forgetJustCreated = (): void => {
  justCreated = null;
};
