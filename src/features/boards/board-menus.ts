import {
  CircleHelp,
  Compass,
  Copy,
  EyeOff,
  Focus,
  Frame,
  Grid3x3,
  Maximize,
  MessageCircleQuestion,
  MousePointer2,
  Network,
  Palette,
  PanelRight,
  Pencil,
  Pin,
  Plus,
  Shapes,
  Spline,
  Trash2,
  Unplug,
  Waypoints,
  X,
} from 'lucide-react';
import {
  boardScope,
  selectFramesByBoard,
  selectNodesByBoard,
  selectQuestionsByConcept,
  transact,
  useEntities,
} from '@/data';
import {
  frameOf,
  NODE_SHAPES,
  setRelationshipsHidden,
  type Board,
  type BoardFrame,
  type BoardNode,
  type ColorName,
  type Id,
  type NodeShape,
} from '@/domain';
import { conceptActions, connectionMenu } from '@/features/knowledge';
import { openInNewTab, routes } from '@/navigation';
import { capitalize, plural } from '@/shared/lib/format';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { SHORTCUTS } from '@/shared/shortcuts';
import { colorEntries } from '@/shared/ui/color-menu';
import { sayBoth } from './board-actions';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';

/** What the menus can do; implemented by the canvas. */
export interface BoardCommands {
  open: (conceptId: Id) => void;
  openQuestions: (conceptId: Id) => void;
  addQuestion: (conceptId: Id) => void;
  rename: (nodeId: Id) => void;
  connect: (conceptId: Id) => void;
  focus: (conceptIds: readonly Id[], hops: number, hideOthers?: boolean) => void;
  explore: (conceptId: Id) => void;
  expand: (conceptId: Id) => void;
  collapse: (conceptId: Id) => void;
  isExpanded: (conceptId: Id) => boolean;
  countHidden: (conceptId: Id) => number;
  keepSuggestions: (conceptIds: readonly Id[]) => void;
  dismissSuggestions: (conceptIds: readonly Id[]) => void;
  restyle: (nodeIds: readonly Id[], style: Partial<Pick<BoardNode, 'shape' | 'color'>>) => void;
  /** Of a frame, everything in it. */
  arrange: (kind: 'layered' | 'organic', ids?: readonly Id[]) => void;
  /** Asks for a board, and places them there as they stand here. */
  copyToBoard: (nodeIds: readonly Id[]) => void;
  remove: (nodeIds: readonly Id[], frameIds?: readonly Id[]) => void;
  /** Around these nodes, or with its corner at a place on the screen. Its title is typed next. */
  addFrame: (around: readonly Id[] | { x: number; y: number }) => void;
  recolorFrames: (frameIds: readonly Id[], color: ColorName) => void;
  putInFrame: (nodeIds: readonly Id[], frameId: Id | null) => void;
  select: (nodeIds: readonly Id[]) => void;
  addConceptAt: (client: { x: number; y: number }) => void;
  /** At the nearest place where the new one covers nothing. */
  addConceptNear: (client: { x: number; y: number }) => void;
  selectAll: () => void;
  showUnconnected: () => void;
  fit: () => void;
}

/** `current` is undefined when several nodes with different styles are selected. */
function appearanceMenu(
  nodeIds: readonly Id[],
  commands: Pick<BoardCommands, 'restyle'>,
  current?: { shape?: NodeShape; color?: ColorName | null },
): MenuEntry[] {
  return [
    {
      type: 'submenu',
      label: 'Color',
      icon: Palette,
      items: [
        {
          label: 'Same as topic',
          checked: current?.color === null,
          onSelect: () => commands.restyle(nodeIds, { color: null }),
        },
        ...colorEntries(current?.color, (color) => commands.restyle(nodeIds, { color })),
      ],
    },
    {
      type: 'submenu',
      label: 'Shape',
      icon: Shapes,
      items: NODE_SHAPES.map((shape) => ({
        label: capitalize(shape),
        checked: current?.shape === shape,
        onSelect: () => commands.restyle(nodeIds, { shape }),
      })),
    },
  ];
}

const copyEntry = (nodeIds: readonly Id[], { copyToBoard }: BoardCommands): MenuEntry => ({
  label: 'Copy to board…',
  icon: Copy,
  onSelect: () => copyToBoard(nodeIds),
});

/** Which of the frames of the board these nodes are in. */
function frameMenu(nodes: readonly BoardNode[], commands: BoardCommands): MenuEntry {
  const state = useEntities.getState();
  const frames = selectFramesByBoard(state).get(nodes[0]?.boardId ?? '') ?? [];
  const nodeIds = nodes.map(({ id }) => id);
  const current = new Set(nodes.map((node) => frameOf(node, state.boardFrames)?.id ?? null));
  const isInAny = [...current].some((id) => id !== null);
  return {
    type: 'submenu',
    label: 'Frame',
    icon: Frame,
    items: [
      ...frames
        .toSorted((a, b) => a.title.localeCompare(b.title))
        .map(({ id, title, color }) => ({
          label: title,
          tone: color,
          checked: current.size === 1 && current.has(id),
          onSelect: () => commands.putInFrame(nodeIds, id),
        })),
      ...(frames.length > 0 ? [{ type: 'separator' } as const] : []),
      {
        label: 'New frame around it',
        icon: Plus,
        shortcut: SHORTCUTS.boardFrame.keys,
        onSelect: () => commands.addFrame(nodeIds),
      },
      {
        label: 'Take out of frame',
        icon: X,
        disabled: !isInAny,
        onSelect: () => commands.putInFrame(nodeIds, null),
      },
    ],
  };
}

const frameColorMenu = (
  frames: readonly BoardFrame[],
  commands: Pick<BoardCommands, 'recolorFrames'>,
): MenuEntry => ({
  type: 'submenu',
  label: 'Background',
  icon: Palette,
  items: colorEntries(frames.length === 1 ? frames[0]!.color : undefined, (color) =>
    commands.recolorFrames(
      frames.map(({ id }) => id),
      color,
    ),
  ),
});

/** For a frame itself. */
export function frameItselfMenu(frame: BoardFrame, commands: BoardCommands): MenuEntry[] {
  const state = useEntities.getState();
  const inside = (selectNodesByBoard(state).get(frame.boardId) ?? [])
    .filter((node) => frameOf(node, state.boardFrames)?.id === frame.id)
    .map(({ id }) => id);
  return [
    {
      label: 'Rename',
      icon: Pencil,
      shortcut: SHORTCUTS.boardRename.keys,
      onSelect: () => commands.rename(frame.id),
    },
    frameColorMenu([frame], commands),
    { type: 'separator' },
    {
      label: 'Select what is in it',
      icon: MousePointer2,
      hint: plural(inside.length, 'concept'),
      disabled: inside.length === 0,
      onSelect: () => commands.select(inside),
    },
    ...(inside.length > 1 ? [arrangeMenu(commands, inside, 'Arrange what is in it')] : []),
    { type: 'separator' },
    {
      label: 'Remove frame',
      icon: X,
      hint: 'keeps its concepts',
      shortcut: SHORTCUTS.boardRemove.keys,
      onSelect: () => commands.remove([], [frame.id]),
    },
  ];
}

export function nodeMenu(node: BoardNode, commands: BoardCommands): MenuEntry[] {
  const { conceptId } = node;
  const questions = selectQuestionsByConcept(useEntities.getState()).get(conceptId)?.length ?? 0;
  const hidden = commands.countHidden(conceptId);
  const expanded = commands.isExpanded(conceptId);
  return [
    {
      label: 'Open knowledge',
      icon: PanelRight,
      shortcut: SHORTCUTS.tableOpen.keys,
      onSelect: () => commands.open(conceptId),
    },
    openInNewTab(routes.concept(conceptId)),
    {
      label: 'Rename',
      icon: Pencil,
      shortcut: SHORTCUTS.boardRename.keys,
      onSelect: () => commands.rename(node.id),
    },
    {
      label: 'Connect to…',
      icon: Spline,
      shortcut: SHORTCUTS.boardConnect.keys,
      onSelect: () => commands.connect(conceptId),
    },
    { type: 'separator' },
    {
      type: 'submenu',
      label: 'Highlight',
      icon: Focus,
      items: [
        {
          label: 'Direct connections',
          shortcut: SHORTCUTS.boardFocus.keys,
          onSelect: () => commands.focus([conceptId], 1),
        },
        { label: 'Within two steps', onSelect: () => commands.focus([conceptId], 2) },
        { label: 'Within three steps', onSelect: () => commands.focus([conceptId], 3) },
        { type: 'separator' },
        {
          label: 'Hide everything unrelated',
          onSelect: () => commands.focus([conceptId], 1, true),
        },
      ],
    },
    expanded
      ? {
          label: 'Collapse connections',
          icon: Network,
          onSelect: () => commands.collapse(conceptId),
        }
      : {
          label: 'Expand connections',
          icon: Network,
          hint: hidden > 0 ? `${hidden} not on this board` : 'none hidden',
          disabled: hidden === 0,
          onSelect: () => commands.expand(conceptId),
        },
    {
      label: 'Explore across boards',
      icon: Compass,
      shortcut: SHORTCUTS.boardExplore.keys,
      onSelect: () => commands.explore(conceptId),
    },
    { type: 'separator' },
    ...appearanceMenu([node.id], commands, node),
    frameMenu([node], commands),
    ...(HAS_QUESTIONS
      ? [
          {
            type: 'submenu' as const,
            label: 'Interview questions',
            icon: MessageCircleQuestion,
            items: [
              {
                label: 'Show related questions',
                icon: CircleHelp,
                hint: String(questions),
                disabled: questions === 0,
                onSelect: () => commands.openQuestions(conceptId),
              },
              {
                label: 'Add question…',
                icon: Plus,
                onSelect: () => commands.addQuestion(conceptId),
              },
            ],
          },
        ]
      : []),
    { type: 'separator' },
    copyEntry([node.id], commands),
    {
      label: 'Remove from board',
      icon: X,
      shortcut: SHORTCUTS.boardRemove.keys,
      onSelect: () => commands.remove([node.id]),
    },
    {
      label: 'Delete concept everywhere',
      icon: Trash2,
      danger: true,
      onSelect: () => conceptActions.remove([conceptId]),
    },
  ];
}

export function selectionMenu(
  nodes: readonly BoardNode[],
  frames: readonly BoardFrame[],
  commands: BoardCommands,
): MenuEntry[] {
  const nodeIds = nodes.map((node) => node.id);
  const frameIds = frames.map((frame) => frame.id);
  const label: MenuEntry = { type: 'label', label: sayBoth(nodes.length, frames.length) };
  if (nodes.length === 0) {
    return [
      label,
      frameColorMenu(frames, commands),
      { type: 'separator' },
      {
        label: 'Remove frames',
        icon: X,
        hint: 'keeps their concepts',
        shortcut: SHORTCUTS.boardRemove.keys,
        onSelect: () => commands.remove([], frameIds),
      },
    ];
  }
  const conceptIds = nodes.map((node) => node.conceptId);
  return [
    label,
    { label: 'Highlight connections', icon: Focus, onSelect: () => commands.focus(conceptIds, 1) },
    ...appearanceMenu(nodeIds, commands),
    ...(frames.length > 0 ? [frameColorMenu(frames, commands)] : [frameMenu(nodes, commands)]),
    arrangeMenu(commands, [...nodeIds, ...frameIds]),
    { type: 'separator' },
    copyEntry(nodeIds, commands),
    {
      label: 'Remove from board',
      icon: X,
      shortcut: SHORTCUTS.boardRemove.keys,
      onSelect: () => commands.remove(nodeIds, frameIds),
    },
    {
      label: 'Delete concepts everywhere',
      icon: Trash2,
      danger: true,
      onSelect: () => conceptActions.remove(conceptIds),
    },
  ];
}

export function suggestionMenu(
  conceptId: Id,
  all: readonly Id[],
  commands: BoardCommands,
): MenuEntry[] {
  return [
    { label: 'Open knowledge', icon: PanelRight, onSelect: () => commands.open(conceptId) },
    {
      label: 'Keep on this board',
      icon: Pin,
      onSelect: () => commands.keepSuggestions([conceptId]),
    },
    {
      label: `Keep all ${all.length} suggestions`,
      icon: Pin,
      onSelect: () => commands.keepSuggestions(all),
    },
    { label: 'Explore across boards', icon: Compass, onSelect: () => commands.explore(conceptId) },
    { type: 'separator' },
    { label: 'Dismiss', icon: X, onSelect: () => commands.dismissSuggestions([conceptId]) },
    { label: 'Dismiss all', icon: X, onSelect: () => commands.dismissSuggestions(all) },
  ];
}

export const arrangeMenu = (
  commands: Pick<BoardCommands, 'arrange'>,
  ids?: readonly Id[],
  label = ids ? 'Arrange selection' : 'Arrange all',
): MenuEntry => ({
  type: 'submenu',
  label,
  icon: Waypoints,
  items: [
    {
      label: 'In layers',
      hint: 'follows directions',
      onSelect: () => commands.arrange('layered', ids),
    },
    {
      label: 'By closeness',
      hint: 'groups related',
      onSelect: () => commands.arrange('organic', ids),
    },
  ],
});

/** Empty when no connection is hidden. */
export function hiddenConnectionsMenu(board: Board): MenuEntry[] {
  const hidden = board.hiddenRelationshipIds;
  if (hidden.length === 0) return [];
  return [
    {
      label: `Show ${plural(hidden.length, 'hidden connection')}`,
      icon: Spline,
      onSelect: () => setHidden(board.id, hidden, false),
    },
  ];
}

export function paneMenu(
  board: Board,
  client: { x: number; y: number },
  commands: BoardCommands,
): MenuEntry[] {
  const { boardGrid, boardSnap, boardLabels, boardMinimap } = usePreferences.getState();
  return [
    {
      label: 'Add concept here',
      icon: Plus,
      hint: 'double-click',
      onSelect: () => commands.addConceptAt(client),
    },
    {
      label: 'Add frame here',
      icon: Frame,
      shortcut: SHORTCUTS.boardFrame.keys,
      onSelect: () => commands.addFrame(client),
    },
    { type: 'separator' },
    arrangeMenu(commands),
    {
      label: 'Find unconnected concepts',
      icon: Unplug,
      onSelect: () => commands.showUnconnected(),
    },
    ...hiddenConnectionsMenu(board),
    {
      label: 'Select all',
      icon: MousePointer2,
      shortcut: SHORTCUTS.boardSelectAll.keys,
      onSelect: () => commands.selectAll(),
    },
    {
      label: 'Fit to screen',
      icon: Maximize,
      shortcut: SHORTCUTS.boardFit.keys,
      onSelect: () => commands.fit(),
    },
    { type: 'separator' },
    {
      type: 'submenu',
      label: 'Canvas',
      icon: Grid3x3,
      items: [
        {
          label: 'Show grid',
          checked: boardGrid,
          onSelect: () => setPreferences({ boardGrid: !boardGrid }),
        },
        {
          label: 'Snap to grid',
          checked: boardSnap,
          onSelect: () => setPreferences({ boardSnap: !boardSnap }),
        },
        {
          label: 'Always show connection labels',
          checked: boardLabels === 'always',
          onSelect: () =>
            setPreferences({ boardLabels: boardLabels === 'always' ? 'auto' : 'always' }),
        },
        {
          label: 'Show overview map',
          checked: boardMinimap,
          onSelect: () => setPreferences({ boardMinimap: !boardMinimap }),
        },
      ],
    },
  ];
}

export const edgeMenu = (boardId: Id, relationshipId: Id, anchor: PopupAnchor): MenuEntry[] =>
  connectionMenu(relationshipId, anchor, {
    boardId,
    extra: [
      {
        label: 'Hide on this board',
        icon: EyeOff,
        onSelect: () => setHidden(boardId, [relationshipId], true),
      },
    ],
  });

function setHidden(boardId: Id, relationshipIds: readonly Id[], hidden: boolean): void {
  transact(
    { label: hidden ? 'Hide connection' : 'Show connections', scope: boardScope(boardId) },
    (tx) => setRelationshipsHidden(tx, boardId, relationshipIds, hidden),
  );
}
