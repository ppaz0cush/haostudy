import type { Board, Id } from '@/domain';
import { isConceptNode, type CanvasNode, type ConceptNode } from '@/features/graph-canvas';
import { removeConnection } from '@/features/knowledge';
import { setPreferences } from '@/shared/preferences';
import { SHORTCUTS, useClipboard, useShortcut } from '@/shared/shortcuts';
import { redoOnBoard, undoOnBoard } from './board-history';
import { readCopied, tellAboutElsewhere, writeCopied } from './copied-concepts';
import { isSuggestionNode } from './use-board-graph';
import type { useBoardCommands } from './use-board-commands';

interface ShortcutOptions {
  board: Board;
  commands: ReturnType<typeof useBoardCommands>;
  nodes: readonly CanvasNode[];
  selectedEdgeId: Id | null;
  canvasCenter: () => { x: number; y: number };
  /** Where the pointer is, or the middle of the canvas while it is somewhere else. */
  pointer: () => { x: number; y: number };
  onFind: () => void;
  onAddFrame: () => void;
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
  onAddFrame,
  isTemporary,
  clearSelection,
}: ShortcutOptions): void {
  const all = nodes.filter((node) => node.selected);
  const selected = all.filter(isConceptNode);
  const frameIds = all.filter((node) => node.type === 'frame').map(({ id }) => id);
  const [first] = selected;
  const single = all.length === 1 && first ? first : null;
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
      if (copied === 'elsewhere') tellAboutElsewhere();
      else if (copied) commands.paste(copied, pointer());
      return copied !== null;
    },
  });

  const always = { outsidePanel: true };
  useShortcut(SHORTCUTS.boardAdd.keys, () => commands.addConceptNear(canvasCenter()), always);
  useShortcut(SHORTCUTS.boardFrame.keys, onAddFrame, always);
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
  useShortcut(SHORTCUTS.boardRename.keys, () => all[0] && commands.rename(all[0].id), {
    enabled: all.length === 1,
    outsidePanel: true,
  });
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
      if (all.length > 0) {
        const suggested = selected.filter((node) => isSuggestionNode(node.id));
        commands.dismissSuggestions(suggested.map((node) => node.data.conceptId));
        commands.remove(
          onBoard.map((node) => node.id),
          frameIds,
        );
      } else if (selectedEdgeId) {
        removeConnection(selectedEdgeId, board.id);
      }
    },
    { enabled: all.length > 0 || selectedEdgeId !== null, outsidePanel: true },
  );

  const nudge = (event: KeyboardEvent) => {
    const [x, y] = NUDGES[event.key.toLowerCase()]!;
    const distance = event.shiftKey ? 40 : 8;
    // What is in a frame goes along with it.
    const moving = all.filter(
      ({ id, parentId }) => !isSuggestionNode(id) && !(parentId && frameIds.includes(parentId)),
    );
    commands.actions.drop(
      commands.placesOf(
        moving.map((node) => ({
          ...node,
          position: {
            x: node.position.x + x * distance,
            y: node.position.y + y * distance,
          },
        })),
      ),
      [],
      { mergeKey: 'nudge' },
    );
  };
  useShortcut(
    Object.keys(NUDGES).flatMap((key) => [key, `shift+${key}`]),
    nudge,
    { enabled: onBoard.length + frameIds.length > 0, outsidePanel: true },
  );

  useShortcut(
    SHORTCUTS.closePanel.keys,
    () => {
      if (isTemporary) commands.clearView();
      else clearSelection();
    },
    {
      enabled: isTemporary || all.length > 0 || selectedEdgeId !== null,
      outsidePanel: true,
    },
  );
}
