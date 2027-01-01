import { hasEffect, takeBackStep, type ChangeSet, type EntityChange } from '@/domain';
import { createRecordingTx } from './entity-store';
import { tellNumbered } from './numbered-names';

/** The changes that take a step back. There are none when nothing can be taken back. */
export function revert(step: ChangeSet): EntityChange[] {
  const tx = createRecordingTx();
  takeBackStep(tx, createRecordingTx(), step);
  const changes = tx.changes();
  if (!hasEffect({ ...step, changes })) return [];
  tellNumbered(tx.numbered);
  return changes;
}
