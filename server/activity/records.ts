import type { RecordChange } from '@/contract';
import {
  contentFieldsOf,
  idsIn,
  takeBackJob,
  type CollectionName,
  type JobNote,
  type RecordRef,
} from '@/domain';
import { WorkingCopy } from '../shared/working-copy';
import { findKindsUsedByOther } from '../workspaces/shared-kinds';
import type { TakenBack, WorkedOn } from './contents';
import { loadRecords } from './load';
import { exists, type Note, type Outline, type Remainder, type Thing } from './outline';
import { cluesOf, type Clue } from './reasons';
import { findUses } from './uses';

/** A connection there that has a kind from here. */
const IN_OTHER_WORKSPACE: RecordRef = { collection: 'relationships', id: 'in-other-workspace' };

interface Part {
  things: readonly Thing[];
  /** What comes later. */
  left: readonly Thing[];
  workedOn: WorkedOn;
  /** Texts as they are about to be saved. */
  texts: readonly RecordChange[];
}

/**
 * Takes back what the job has done to these records, with everything that this changes in others. Of what is `unclear`, only
 * a later part can say whether something still needs it.
 */
export async function takeBackRecords(
  db: D1Database,
  outline: Outline,
  { things, left, workedOn, texts }: Part,
): Promise<TakenBack & { unclear: Thing[] }> {
  const { workspace, isBringingBack, notes, step } = outline;
  const loaded = await loadRecords(db, outline, things);
  const [tx, now] = [0, 1].map(() => new WorkingCopy(workspace, loaded.found)) as [
    WorkingCopy,
    WorkingCopy,
  ];
  const created = new Map<RecordRef, Thing>(
    things
      .filter(exists)
      .map((thing) => [{ collection: thing.table as CollectionName, id: thing.id }, thing]),
  );
  const refs = [...created.keys()];
  const newKinds = refs.flatMap(({ collection, id }) =>
    collection === 'relationshipTypes' ? id : [],
  );
  const usedByOther = await findKindsUsedByOther(db, newKinds);
  const { stays, going, unclear } = takeBackJob(tx, now, {
    notes: [...loaded.notes.keys()],
    incomplete: loaded.incomplete,
    created: refs,
    // What undoing has brought back is not new, so arranging it is work like any other.
    newBoards: new Set(
      isBringingBack
        ? []
        : notes.flatMap((it) => (it.table === 'boards' && !it.wasThere ? it.id : [])),
    ),
    deleted: new Set(notes.flatMap((it) => (it.wasThere && !it.isThere ? it.id : []))),
    rewritten: workedOn.things,
    uses: [
      ...usedByOther.map((of) => ({ of, by: IN_OTHER_WORKSPACE })),
      ...(await findUses(db, {
        workspaceId: workspace.id,
        created: new Map([...created].map(([ref, it]) => [ref, it.notes.at(-1)!.first])),
        untouchedTexts: workedOn.untouchedTexts,
        texts,
        returning: [...loaded.notes.keys()].flatMap(({ collection, id, before, after }) =>
          before && !after && !now.get(collection, id)
            ? contentFieldsOf(collection).flatMap((field) =>
                idsIn(before, field).map((text) => [collection, id, text]),
              )
            : [],
        ),
        loaded: new Set(loaded.found.flatMap(([, found]) => found.map(({ id }) => id))),
      })),
    ],
    parentOf: loaded.parentOf,
    undecided: new Set(left.flatMap((it) => (exists(it) ? it.id : []))),
  });

  const remainders = new Map<Note, Remainder>(
    loaded.withoutText.map((note) => [note, { because: 'missing' }]),
  );
  const clues: Clue[] = [];
  for (const [ref, stay] of stays) {
    const note = loaded.notes.get(ref as JobNote);
    const thing = created.get(ref);
    const history = note ? [note] : thing!.notes;
    const isNeededByOther = stay.by === IN_OTHER_WORKSPACE;
    // Nobody here can look at what needs it.
    const remainder: Remainder = isNeededByOther ? { because: 'needed' } : { ...stay };
    // What is needed can go later, and then all of it goes. What somebody has worked on stays, and the rest of it is done.
    for (const one of stay.because === 'needed' ? history : history.slice(-1)) {
      remainders.set(one, remainder);
    }
    if (isNeededByOther) continue;
    // A text can also stay because of a drawing in it, so it is not certain any more who is the reason.
    if (workedOn.things.has(ref.id) && workedOn.drawings.size > 0) continue;
    clues.push(
      ...cluesOf(ref, remainder, {
        now: now.get(ref.collection, ref.id),
        since: history.at(-1)!.first,
        leftText: (id) => notes.find((it) => it.id === id && !it.wasThere)?.after ?? null,
      }),
    );
  }

  // Not all of what goes was loaded.
  const gone = new Set(going.map(({ id }) => id));
  const changes: RecordChange[] = [
    ...tx.changes().filter(({ id }) => !gone.has(id)),
    ...going.map(({ collection, id }) => ({ table: collection, id, value: null })),
  ];
  return {
    changes: changes.map((change) => (change.value === null ? { ...change, step } : change)),
    stays: remainders,
    clues,
    unclear: unclear.map((ref) => created.get(ref)!),
  };
}
