import { hasEffect, takeBackStep, type ChangeSet, type EntityChange } from '@/domain';
import { createRecordingTx } from './entity-store';

/** The changes that take a step back. There are none when nothing can be taken back. */
export function revert(step: ChangeSet): EntityChange[] {
  const tx = createRecordingTx();
  takeBackStep(tx, createRecordingTx(), step);
  const changes = tx.changes();
  return hasEffect({ ...step, changes }) ? changes : [];
}
