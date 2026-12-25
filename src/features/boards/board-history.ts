import { APP_SCOPE, boardScope, redo, undo, useHistory } from '@/data';
import type { Id } from '@/domain';
import { toastUndo } from '@/shared/ui/toast';

/**
 * Concepts can be deleted or edited from a board, too, and that is part of the general history.
 * Leaving it out would make Ctrl+Z take back an older step than the one just done.
 */
const scopesOn = (boardId: Id) => [boardScope(boardId), APP_SCOPE];

export const undoOnBoard = (boardId: Id): void =>
  toastUndo('undone', undo(scopesOn(boardId), boardId));

export const redoOnBoard = (boardId: Id): void =>
  toastUndo('redone', redo(scopesOn(boardId), boardId));

export const useBoardHistory = (boardId: Id) => useHistory(scopesOn(boardId), boardId);
