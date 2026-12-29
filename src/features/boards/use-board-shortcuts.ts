import type { Board, Id } from '@/domain';
import type { ConceptNode } from '@/features/graph-canvas';
import { removeConnection } from '@/features/knowledge';
import { setPreferences } from '@/shared/preferences';
import { SHORTCUTS, useClipboard, useShortcut } from '@/shared/shortcuts';
import { redoOnBoard, undoOnBoard } from './board-history';
import { readCopied, writeCopied } from './copied-concepts';
import { isSuggestionNode } from './use-board-graph';
import type { useBoardCommands } from './use-board-commands';

interface ShortcutOptions {
  board: Board;
  commands: ReturnType<typeof useBoardCommands>;
  nodes: readonly ConceptNode[];
  selectedEdgeId: Id | null;
  canvasCenter: () => { x: number; y: number };
  /** Where the pointer is, or the middle of the canvas while it is somewhere else. */
  pointer: () => { x: number; y: number };
  onFind: () => void;
  /** Whether Escape has something to clear on the canvas. */
  isTemporary: boolean;
  clearSelection: () => void;
}

const NUDGES: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

export function useBoardShortcuts({
  board,
  commands,
  nodes,
  selectedEdgeId,
  canvasCenter,
  pointer,
  onFind,
  isTemporary,
  clearSelection,
}: ShortcutOptions): void {
  const selected = nodes.filter((node) => node.selected);
  const [first] = selected;
  const single = selected.length === 1 && first ? first : null;
  const onBoard = selected.filter((node) => !isSuggestionNode(node.id));

  useShortcut(SHORTCUTS.undo.keys, () => undoOnBoard(board.id));
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => redoOnBoard(board.id));
  useShortcut(SHORTCUTS.boardFind.keys, onFind, { inInputs: true });

  useClipboard({
    onCopy: (data) => {
      const copied = commands.copy(onBoard.map((node) => node.id));
      if (copied) writeCopied(data, copied);
      return copied !== null;
    },
    onPaste: (data) => {
      const copied = readCopied(data);
      if (copied) commands.paste(copied, pointer());
      return copied !== null;
    },
  });

  const always = { outsidePanel: true };
  useShortcut(SHORTCUTS.boardAdd.keys, () => commands.addConceptNear(canvasCenter()), always);
  useShortcut(SHORTCUTS.boardFit.keys, commands.fit, always);
  useShortcut(SHORTCUTS.boardSelectAll.keys, commands.selectAll, always);
  useShortcut(SHORTCUTS.boardHand.keys, () => setPreferences({ boardTool: 'hand' }), always);
  useShortcut(SHORTCUTS.boardSelect.keys, () => setPreferences({ boardTool: 'select' }), always);

  const withSingle = (run: (node: ConceptNode) => void) => () => single && run(single);
  const forSingle = { enabled: single !== null, outsidePanel: true };
  useShortcut(
    SHORTCUTS.tableOpen.keys,
    withSingle((node) => commands.open(node.data.conceptId)),
    forSingle,
  );
  useShortcut(
    SHORTCUTS.boardRename.keys,
    withSingle((node) => commands.rename(node.id)),
    forSingle,
  );
  useShortcut(
    SHORTCUTS.boardConnect.keys,
    withSingle((node) => commands.connect(node.data.conceptId)),
    forSingle,
  );
  useShortcut(
    SHORTCUTS.boardAddConnected.keys,
    withSingle((node) => commands.addConnected(node.data.conceptId)),
    forSingle,
  );
  useShortcut(
    SHORTCUTS.boardExplore.keys,
    withSingle((node) => commands.explore(node.data.conceptId)),
    forSingle,
  );
  useShortcut(
    SHORTCUTS.boardFocus.keys,
    () =>
      commands.focus(
        selected.map((node) => node.data.conceptId),
        1,
      ),
    { enabled: selected.length > 0, outsidePanel: true },
  );

  useShortcut(
    [SHORTCUTS.boardRemove.keys, 'backspace'],
    (event) => {
      // Holding the key would go on to delete the selected connection everywhere.
      if (event.repeat) return;
      if (selected.length > 0) {
        const suggested = selected.filter((node) => isSuggestionNode(node.id));
        commands.dismissSuggestions(suggested.map((node) => node.data.conceptId));
        commands.remove(onBoard.map((node) => node.id));
      } else if (selectedEdgeId) {
        removeConnection(selectedEdgeId, board.id);
      }
    },
    { enabled: selected.length > 0 || selectedEdgeId !== null, outsidePanel: true },
  );

  const nudge = (event: KeyboardEvent) => {
    const [x, y] = NUDGES[event.key.toLowerCase()]!;
    const distance = event.shiftKey ? 40 : 8;
    commands.actions.update(
      onBoard.map((node) => ({
        id: node.id,
        x: Math.round(node.position.x) + x * distance,
        y: Math.round(node.position.y) + y * distance,
      })),
      'Move concepts',
      'nudge',
    );
  };
  useShortcut(
    Object.keys(NUDGES).flatMap((key) => [key, `shift+${key}`]),
    nudge,
    { enabled: onBoard.length > 0, outsidePanel: true },
  );

  useShortcut(
    SHORTCUTS.closePanel.keys,
    () => {
      if (isTemporary) commands.clearView();
      else clearSelection();
    },
    {
      enabled: isTemporary || selected.length > 0 || selectedEdgeId !== null,
      outsidePanel: true,
    },
  );
}
