import { transact, undoHandle, useEntities } from '@/data';
import {
  ownFieldIn,
  setDates,
  setValue,
  updateConcepts,
  updateQuestions,
  type Concept,
  type FieldValue,
  type Id,
  type Question,
  type Tx,
} from '@/domain';
import { toast } from '@/shared/ui/toast';
import { labelOf, type DetailOwner, type Details, type FieldName } from './fields';

/** Gives a field the value that it had, as an ordinary change with its own undo. */
export function putBack(owner: DetailOwner, field: FieldName, earlier: Details): void {
  const name = labelOf(field, useEntities.getState());
  const { isDone, missing } = transact(
    { label: `Restore ${name.toLowerCase()}`, restoresDates: field === 'createdAt' },
    (tx) => change(tx, owner, field, earlier),
  );
  if (!isDone) {
    toast({
      title: `${name} was not changed`,
      description:
        missing > 0
          ? 'What it referred to does not exist any more. It may be in the trash.'
          : 'This value does not fit to the others any more.',
    });
    return;
  }
  toast({
    title: `Restored the earlier value of “${name}”`,
    description:
      missing > 0
        ? `Without ${missing === 1 ? 'one that does' : `${missing} that do`} not exist any more.`
        : undefined,
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

const LINKED = { topicIds: 'topics', subpageIds: 'subpages', conceptIds: 'concepts' } as const;

/** `missing` counts the links that cannot come back, because they lead to something that is deleted. */
function change(
  tx: Tx,
  { collection, id }: DetailOwner,
  field: FieldName,
  earlier: Details,
): { isDone: boolean; missing: number } {
  if (field === 'createdAt') {
    const { createdAt } = earlier;
    return {
      isDone: createdAt !== undefined && setDates(tx, collection, id, { createdAt }),
      missing: 0,
    };
  }
  const ownId = ownFieldIn(field);
  if (ownId !== null) return putBackOwn(tx, id, ownId, earlier[`field:${ownId}`]);
  if (field === 'typeId' && earlier.typeId && !tx.get('choices', earlier.typeId)) {
    return { isDone: false, missing: 1 };
  }
  let patch: Partial<Concept & Question> = { [field]: earlier[field] };
  let missing = 0;
  if (field in LINKED) {
    const target = LINKED[field as keyof typeof LINKED];
    const ids: readonly Id[] = earlier[field as keyof typeof LINKED] ?? [];
    const existing = ids.filter((linked) => tx.get(target, linked));
    missing = ids.length - existing.length;
    if (missing > 0 && existing.length === 0) return { isDone: false, missing };
    patch = { [field]: existing };
  }
  if (collection === 'concepts') updateConcepts(tx, [id], patch);
  else updateQuestions(tx, [id], patch);
  return { isDone: true, missing };
}

/** Choices that were deleted since cannot come back with it. */
function putBackOwn(
  tx: Tx,
  conceptId: Id,
  fieldId: Id,
  value: FieldValue | undefined,
): { isDone: boolean; missing: number } {
  if (!Array.isArray(value)) return { isDone: setValue(tx, [conceptId], fieldId, value), missing: 0 };
  const existing = value.filter((choice: Id) => tx.get('choices', choice));
  const missing = value.length - existing.length;
  if (missing > 0 && existing.length === 0) return { isDone: false, missing };
  return { isDone: setValue(tx, [conceptId], fieldId, existing), missing };
}
