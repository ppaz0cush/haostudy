import { isNewSpace, type Space } from '@/domain';
import { SPACE } from '../config/space';

interface Entry {
  /** Different from all others in the same list, and always the same. */
  id: string;
  /** In which workspaces it is there. In Tech and Life, if nothing is said. */
  spaces?: readonly Space[];
}

/**
 * A list that one feature reads and that is filled by others, without either of them knowing the other. The feature that reads it makes it, beside the type of its entries.
 * `src/app/plugged-in.ts` fills it once, before anything is shown, so a part comes or goes with one line there.
 */
export interface Registry<T extends Entry> {
  /** What there is in this workspace, in the order in which it is shown. Nothing in a test that has filled nothing. */
  all: () => readonly T[];
  find: (id: string) => T | undefined;
  /** Replaces what was in it. */
  plug: (entries: readonly T[]) => void;
}

export function createRegistry<T extends Entry>(): Registry<T> {
  let present: readonly T[] = [];
  return {
    all: () => present,
    find: (id) => present.find((entry) => entry.id === id),
    plug(entries) {
      const ids = entries.map(({ id }) => id);
      const twice = ids.find((id, index) => ids.indexOf(id) !== index);
      if (twice) throw new Error(`There are two entries with the id "${twice}"`);
      present = entries.filter(({ spaces }) =>
        spaces ? spaces.includes(SPACE) : isNewSpace(SPACE),
      );
    },
  };
}
