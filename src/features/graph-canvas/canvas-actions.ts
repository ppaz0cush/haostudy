import { createContext } from 'react';
import type { Id } from '@/domain';
import type { Box } from '@/shared/lib/edge-geometry';

interface CanvasActions {
  /** Node whose title is being edited. */
  renamingId: Id | null;
  onRename: (nodeId: Id, title: string) => void;
  onRenameEnd: () => void;
  onResizeEnd: (nodeId: Id, box: Box) => void;
  /** Shows the connected concepts that are not visible yet. */
  onExpand: (conceptId: Id) => void;
  /** Makes a suggestion permanent. */
  onKeep?: (conceptId: Id) => void;
}

/** What nodes can ask their canvas to do. Boards and exploration answer differently. */
export const CanvasActionsContext = createContext<CanvasActions>({
  renamingId: null,
  onRename: () => {},
  onRenameEnd: () => {},
  onResizeEnd: () => {},
  onExpand: () => {},
});
