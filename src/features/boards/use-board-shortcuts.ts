import type { RefObject } from 'react';
import { transact, undoHandle, boardScope } from '@/data';
import { deleteRelationships, type Board, type Id } from '@/domain';
import type { ConceptNode } from '@/features/graph-canvas';
import { setPreferences } from '@/shared/preferences';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { toast } from '@/shared/ui/toast';
import { redoOnBoard, undoOnBoard } from './board-history';
import { isSuggestionNode } from './use-board-graph';
import type { useBoardCommands } from './use-board-commands';

interface ShortcutOptions {
  board: Board;
  /** The canvas with its header. Elsewhere, for example in the side panel, keys mean something else. */
  area: RefObject<Element | null>;
  commands: ReturnType<typeof useBoardCommands>;
  nodes: readonly ConceptNode[];
  selectedEdgeId: Id | null;
  canvasCenter: () => { x: number; y: number };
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
  area,
  commands,
  nodes,
  selectedEdgeId,
  canvasCenter,
  onFind,
  isTemporary,
  clearSelection,
}: ShortcutOptions): void {
  const scope = boardScope(board.id);
  const selected = nodes.filter((node) => node.selected);
  const [first] = selected;
  const single = selected.length === 1 && first ? first : null;
  const onBoard = selected.filter((node) => !isSuggestionNode(node.id));

  useShortcut(SHORTCUTS.undo.keys, () => undoOnBoard(board.id));
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => redoOnBoard(board.id));
  useShortcut(SHORTCUTS.boardFind.keys, onFind, { inInputs: true });

  const always = { within: area };
  useShortcut(SHORTCUTS.boardAdd.keys, () => commands.addConceptAt(canvasCenter()), always);
  useShortcut(SHORTCUTS.boardFit.keys, commands.fit, always);
  useShortcut(SHORTCUTS.boardSelectAll.keys, commands.selectAll, always);
  useShortcut(SHORTCUTS.boardHand.keys, () => setPreferences({ boardTool: 'hand' }), always);
  useShortcut(SHORTCUTS.boardSelect.keys, () => setPreferences({ boardTool: 'select' }), always);

  const withSingle = (run: (node: ConceptNode) => void) => () => single && run(single);
  const forSingle = { enabled: single !== null, within: area };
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
    { enabled: selected.length > 0, within: area },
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
        transact({ label: 'Delete connection', scope }, (tx) =>
          deleteRelationships(tx, [selectedEdgeId]),
        );
        toast({
          title: 'Connection deleted',
          action: { label: 'Undo', onClick: undoHandle(scope) },
        });
      }
    },
    { enabled: selected.length > 0 || selectedEdgeId !== null, within: area },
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
    { enabled: onBoard.length > 0, within: area },
  );

  useShortcut(
    SHORTCUTS.closePanel.keys,
    () => {
      if (isTemporary) commands.clearView();
      else clearSelection();
    },
    { enabled: isTemporary || selected.length > 0 || selectedEdgeId !== null },
  );
}
