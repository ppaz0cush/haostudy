import { transact, undoHandle } from '@/data';
import type { Id, Tx } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';

interface Addition {
  /** For "Added topic to 3 concepts". */
  what: string;
  noun: string;
  /** Something can have been deleted since it was selected. */
  linksOf: (tx: Tx, id: Id) => readonly Id[] | undefined;
  setLinks: (tx: Tx, id: Id, links: readonly Id[]) => void;
}

/** What to do with what is chosen for several records: each gets it in addition to what it has. */
export const addToAll =
  (ids: readonly Id[], { what, noun, linksOf, setLinks }: Addition) =>
  (added: readonly Id[]): void => {
    transact({ label: `Add ${what}` }, (tx) => {
      for (const id of ids) setLinks(tx, id, [...new Set([...(linksOf(tx, id) ?? []), ...added])]);
    });
    toast({
      title: `Added ${what} to ${plural(ids.length, noun)}`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  };
