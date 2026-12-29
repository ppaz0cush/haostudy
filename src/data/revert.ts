import {
  drawingOf,
  hasEffect,
  takeBackStep,
  type Board,
  type ChangeSet,
  type EntityChange,
} from '@/domain';
import { getCachedDrawing } from './drawings';
import { createRecordingTx } from './entity-store';

/** The changes that take a step back. There are none when nothing can be taken back. */
export function revert(step: ChangeSet): EntityChange[] {
  const tx = createRecordingTx();
  takeBackStep(tx, createRecordingTx(), step, isDrawnOn);
  const changes = tx.changes();
  return hasEffect({ ...step, changes }) ? changes : [];
}

/** A picture that was made of it since is no change, and does not count as one. */
function isDrawnOn(board: Board): boolean {
  const drawing = getCachedDrawing(drawingOf(board) ?? '');
  return drawing !== undefined && drawing.updatedAt !== drawing.createdAt;
}
