import {
  hasEffect,
  takeBackStep,
  type ChangeSet,
  type EntityChange,
  type NumberedName,
} from '@/domain';
import { createRecordingTx } from './entity-store';
import { tellNumbered } from './numbered-names';

/** The changes that take a step back, and what could not get its name back. There are none when nothing can be taken back. */
export function revert(step: ChangeSet): {
  changes: EntityChange[];
  numbered: readonly NumberedName[];
} {
  const tx = createRecordingTx();
  takeBackStep(tx, createRecordingTx(), step);
  const changes = tx.changes();
  if (!hasEffect({ ...step, changes })) return { changes: [], numbered: [] };
  tellNumbered(tx.numbered);
  return { changes, numbered: tx.numbered };
}
