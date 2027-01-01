import {
  adoptOwnerless,
  deleteForGood,
  restoreFromTrash,
  undoHandle,
  useEntities,
  type OwnerlessContent,
  type TrashEntry,
} from '@/data';
import { plural, reasonOf } from '@/shared/lib/format';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { describeProblems, entryTitle } from './describe-entry';

const FOR_GOOD = 'This cannot be undone.';
const DELETE = 'Delete for good';
/** Nobody knows any more whether it was shared, so this is said about every concept. */
const ONLY_HIS = 'Only you can read it, also if it was shared before.';

/** What can be done with the trash. Everything reports its problems itself. */
export const trashActions = {
  async restore(entry: TrashEntry): Promise<void> {
    const title = entryTitle(entry);
    try {
      const result = await restoreFromTrash(entry.step, 'Restore from trash');
      if (!result) {
        toast({
          title: `${title} is not in the trash any more`,
          description: 'It was restored or deleted for good somewhere else.',
        });
        return;
      }
      const description =
        [describeProblems(result), result.restored.concepts ? ONLY_HIS : '']
          .filter(Boolean)
          .join(' ') || undefined;
      if (Object.keys(result.restored).length === 0) {
        toast({ title: `${title} could not be restored`, description });
        return;
      }
      toast({
        title: `Restored ${title}`,
        description,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    } catch (error) {
      toast({ title: `${title} could not be restored`, description: reasonOf(error) });
    }
  },

  /** `revision` is that of the list in which the user has seen it, here and below. */
  async remove(entry: TrashEntry, revision: number): Promise<void> {
    await askAndDelete(
      `Delete ${entryTitle(entry)} for good?`,
      `Everything that was deleted with it goes too, with texts, drawings and their earlier versions. ${FOR_GOOD}`,
      () => deleteForGood(revision, { step: entry.step }),
    );
  },

  async empty(count: number, revision: number): Promise<void> {
    await askAndDelete(
      'Empty the trash?',
      `${plural(count, 'entry', 'entries')} will be deleted for good, with their texts, drawings and earlier versions. ${FOR_GOOD}`,
      () => deleteForGood(revision),
    );
  },

  async adopt(content: OwnerlessContent): Promise<void> {
    const what = nameOf(content);
    try {
      const conceptId = await adoptOwnerless(content);
      const title = useEntities.getState().concepts.get(conceptId)?.title;
      toast({
        title: `Restored the ${what}`,
        description: `It is on the page of “${title}” now.`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    } catch (error) {
      toast({ title: `The ${what} could not be restored`, description: reasonOf(error) });
    }
  },

  async removeContent(content: OwnerlessContent, revision: number): Promise<void> {
    await askAndDelete(
      `Delete this ${nameOf(content)} for good?`,
      `Its earlier versions go too. ${FOR_GOOD}`,
      () => deleteForGood(revision, { content: { table: content.table, id: content.id } }),
    );
  },
};

const nameOf = ({ table }: OwnerlessContent) => (table === 'documents' ? 'text' : 'drawing');

async function askAndDelete(
  title: string,
  description: string,
  run: () => Promise<void>,
): Promise<void> {
  if (!(await confirm({ title, description, confirmLabel: DELETE, danger: true }))) return;
  try {
    await run();
  } catch (error) {
    toast({ title: 'It could not be deleted for good', description: reasonOf(error) });
  }
}
