import {
  AlignCenterHorizontal,
  ArrowUpRight,
  Copy,
  EyeOff,
  Eye,
  Frame,
  Lightbulb,
  Link2,
  Maximize,
  MessageSquareText,
  MousePointer2,
  Palette,
  Pencil,
  Plus,
  Shapes,
  Spline,
  Trash2,
  Type,
  Unlink,
  Waypoints,
} from 'lucide-react';
import { useEntities } from '@/data';
import {
  ALIGNMENTS,
  findFrame,
  findNode,
  moveIntoFrame,
  NODE_SHAPES,
  type Point,
} from '@/domain';
import { openConcept, openInNewTab, routes } from '@/navigation';
import { capitalize, plural } from '@/shared/lib/format';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { colorEntries } from '@/shared/ui/color-menu';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { editWords } from '../nodes/edit-words';
import { kindEntries, lineMenu, nameOfKind } from '../nodes/lines';
import type { GraphEditing } from './editing';
import { existingConcept } from './knowledge';
import type { GraphCommands } from './use-graph-commands';

export interface MenuContext {
  editing: GraphEditing;
  commands: GraphCommands;
  rename: (id: string) => void;
  select: (ids: readonly string[]) => void;
}

/** A menu gives the focus back when it closes, which would end the writing at once. */
const afterMenu = (write: () => void) => () => void setTimeout(write);

const graphOf = ({ editing }: MenuContext) => editing.store.getState().graph;

/** Nothing is checked when several things look different. */
export function looksMenu(ids: readonly string[], { editing }: MenuContext): MenuEntry[] {
  const { nodes, frames } = editing.store.getState().graph;
  const [own, areas] = [nodes, frames].map((all) => all.filter(({ id }) => ids.includes(id)));
  const colors = new Set([...own!, ...areas!].map(({ color }) => color));
  const shapes = new Set(nodes.filter(({ id }) => ids.includes(id)).map(({ shape }) => shape));
  return [
    {
      type: 'submenu',
      label: 'Color',
      icon: Palette,
      items: [
        {
          label: 'None',
          checked: colors.size === 1 && colors.has(undefined),
          onSelect: () => editing.restyle(ids, { color: null }),
        },
        ...colorEntries(colors.size === 1 ? [...colors][0] : undefined, (color) =>
          editing.restyle(ids, { color }),
        ),
      ],
    },
    ...(own!.length > 0
      ? [
          {
            type: 'submenu' as const,
            label: 'Shape',
            icon: Shapes,
            items: NODE_SHAPES.map((shape) => ({
              label: capitalize(shape),
              checked: shapes.size === 1 && shapes.has(shape),
              onSelect: () => {
                editing.restyle(ids, { shape });
                setPreferences({ newNodeShape: shape });
              },
            })),
          },
        ]
      : []),
  ];
}

function frameEntry(ids: readonly string[], context: MenuContext): MenuEntry {
  const { editing, commands, rename } = context;
  const graph = graphOf(context);
  const current = new Set(
    ids.map((id) => findFrame(graph, findNode(graph, id)?.frameId)?.id ?? null),
  );
  const put = (frameId: string | null) =>
    editing.commit((copy) => moveIntoFrame(copy, frameId, ids));
  return {
    type: 'submenu',
    label: 'Frame',
    icon: Frame,
    items: [
      ...graph.frames.map(({ id, title, color }) => ({
        label: title,
        tone: color,
        checked: current.size === 1 && current.has(id),
        onSelect: () => put(id),
      })),
      ...(graph.frames.length > 0 ? [{ type: 'separator' } as const] : []),
      {
        label: 'New frame around it',
        icon: Plus,
        shortcut: 'f',
        onSelect: afterMenu(() => rename(commands.addFrame(ids, { x: 0, y: 0 }))),
      },
      {
        label: 'Take out of frame',
        disabled: [...current].every((id) => id === null),
        onSelect: () => put(null),
      },
    ],
  };
}

export const arrangeEntry = (
  { commands }: Pick<MenuContext, 'commands'>,
  ids?: readonly string[],
): MenuEntry & { type: 'submenu' } => ({
  type: 'submenu',
  label: ids ? 'Arrange selection' : 'Arrange all',
  icon: Waypoints,
  items: [
    {
      label: 'In layers',
      hint: 'follows arrows',
      onSelect: () => commands.arrange('layered', ids),
    },
    {
      label: 'By closeness',
      hint: 'groups related',
      onSelect: () => commands.arrange('organic', ids),
    },
  ],
});

export const alignEntry = (
  { commands }: Pick<MenuContext, 'commands'>,
  ids: readonly string[],
): MenuEntry & { type: 'submenu' } => ({
  type: 'submenu',
  label: 'Align',
  icon: AlignCenterHorizontal,
  items: [
    ...ALIGNMENTS.map((how) => ({
      label: capitalize(how),
      onSelect: () => commands.align(ids, how),
    })),
    { type: 'separator' },
    {
      label: 'Same space across',
      disabled: ids.length < 3,
      onSelect: () => commands.spread(ids, 'across'),
    },
    {
      label: 'Same space down',
      disabled: ids.length < 3,
      onSelect: () => commands.spread(ids, 'down'),
    },
  ],
});

/** What belongs to a node that is a concept, or could become one. The bar has the same. */
export function nodeMenu(id: string, anchor: PopupAnchor, context: MenuContext): MenuEntry[] {
  const { editing, commands } = context;
  const node = findNode(graphOf(context), id);
  if (!node) return [];
  const conceptId = existingConcept(node, useEntities.getState());
  const at = commands.elementOf(id) ?? anchor;
  return [
    ...(conceptId
      ? [
          { label: 'Open', icon: ArrowUpRight, shortcut: 'o', onSelect: () => openConcept(conceptId) },
          openInNewTab(routes.concept(conceptId)),
        ]
      : commands.canMakeConcepts
        ? [
            {
              label: 'Make it a concept',
              icon: Lightbulb,
              shortcut: 'c',
              disabled: !node.text.trim(),
              onSelect: () => commands.makeConcepts([id]),
            },
          ]
        : []),
    {
      label: conceptId ? 'Point to another concept…' : 'Point to a concept…',
      icon: Link2,
      shortcut: '@',
      onSelect: afterMenu(() => commands.choosePointer(id, at)),
    },
    ...(node.link
      ? [
          {
            label: 'Take off the concept',
            icon: Unlink,
            hint: 'keeps its page',
            onSelect: () => commands.takeOff(id),
          },
        ]
      : []),
    ...(conceptId && !node.isNamed
      ? [{ label: 'Show its name', icon: Type, onSelect: () => commands.showName(id) }]
      : []),
    {
      label: node.note ? 'Edit note' : 'Add a note',
      icon: MessageSquareText,
      shortcut: 'm',
      onSelect: afterMenu(() => at instanceof Element && commands.showNote(id, at, true)),
    },
    { type: 'separator' },
    {
      label: 'Edit words',
      icon: Pencil,
      shortcut: 'enter',
      onSelect: afterMenu(() => editing.write(id)),
    },
    {
      label: 'Add a connected one',
      icon: Plus,
      shortcut: 'tab',
      onSelect: afterMenu(() => commands.addBeside(id)),
    },
    ...looksMenu([id], context),
    frameEntry([id], context),
    { type: 'separator' },
    {
      label: 'Duplicate',
      icon: Copy,
      shortcut: 'mod+d',
      // A concept is on a graph once.
      disabled: conceptId !== null,
      onSelect: () => commands.duplicate([id]),
    },
    {
      label: 'Remove from graph',
      icon: Trash2,
      shortcut: 'delete',
      danger: true,
      onSelect: () => commands.remove([id]),
    },
  ];
}

export function selectionMenu(ids: readonly string[], context: MenuContext): MenuEntry[] {
  const { commands } = context;
  const graph = graphOf(context);
  const nodeIds = ids.filter((id) => findNode(graph, id));
  const texts = nodeIds.filter((id) => !commands.isConcept(id));
  return [
    { type: 'label', label: plural(ids.length, 'thing') },
    ...(texts.length > 0 && commands.canMakeConcepts
      ? [
          {
            label: `Make ${plural(texts.length, 'concept')}`,
            icon: Lightbulb,
            shortcut: 'c',
            onSelect: () => commands.makeConcepts(texts),
          },
        ]
      : []),
    ...looksMenu(ids, context),
    alignEntry(context, ids),
    arrangeEntry(context, ids),
    ...(nodeIds.length > 0 ? [frameEntry(nodeIds, context)] : []),
    { type: 'separator' },
    {
      label: 'Duplicate',
      icon: Copy,
      shortcut: 'mod+d',
      onSelect: () => commands.duplicate(ids),
    },
    {
      label: 'Remove from graph',
      icon: Trash2,
      shortcut: 'delete',
      danger: true,
      onSelect: () => commands.remove(ids),
    },
  ];
}

export function frameMenu(id: string, context: MenuContext): MenuEntry[] {
  const { commands, rename, select } = context;
  const inside = commands.inFrame(id);
  return [
    { label: 'Rename', icon: Pencil, shortcut: 'enter', onSelect: afterMenu(() => rename(id)) },
    ...looksMenu([id], context),
    {
      label: 'Select what is in it',
      icon: MousePointer2,
      disabled: inside.length === 0,
      onSelect: () => select(inside),
    },
    { type: 'separator' },
    {
      label: 'Remove frame',
      icon: Trash2,
      hint: 'keeps what is in it',
      shortcut: 'delete',
      onSelect: () => commands.remove([id]),
    },
  ];
}

/** Of a line between two concepts, or of an arrow that is only drawn. */
export function arrowMenu(id: string, at: PopupAnchor, context: MenuContext): MenuEntry[] {
  const { editing, commands } = context;
  const arrow = graphOf(context).arrows.find((one) => one.id === id);
  const place = at instanceof Element ? at : new DOMRect(at.x, at.y, 0, 0);
  if (!arrow) {
    return lineMenu(id, at, [
      { label: 'Hide here', icon: EyeOff, onSelect: () => commands.hideLine(id) },
    ]);
  }
  const change = (next: Partial<typeof arrow>) =>
    editing.commit((copy) => {
      Object.assign(copy.arrows.find((one) => one.id === id) ?? {}, next);
    });
  return [
    {
      label: 'Words of your own…',
      icon: Pencil,
      onSelect: () =>
        editWords(at, {
          label: 'Words on the arrow',
          value: arrow.text,
          placeholder: nameOfKind(arrow.typeId) || 'Words on the arrow',
          onCommit: (text) => change({ text }),
        }),
    },
    {
      type: 'submenu',
      label: 'Kind',
      icon: Shapes,
      items: kindEntries(arrow.typeId, (typeId) => change({ typeId, text: '' })),
    },
    {
      label: arrow.note ? 'Edit note' : 'Add a note',
      icon: MessageSquareText,
      onSelect: afterMenu(() => commands.showNote(id, place, true)),
    },
    {
      label: 'Turn it around',
      icon: Spline,
      onSelect: () => change({ from: arrow.to, to: arrow.from }),
    },
    { type: 'separator' },
    {
      label: 'Delete arrow',
      icon: Trash2,
      shortcut: 'delete',
      danger: true,
      onSelect: () => commands.removeArrow(id),
    },
  ];
}

/** Of the empty canvas. `at` is where it was clicked, on the graph. */
export function canvasMenu(at: Point, context: MenuContext): MenuEntry[] {
  const { commands, rename } = context;
  const { boardGrid, boardSnap, boardMinimap, boardLabels } = usePreferences.getState();
  const hidden = commands.countHidden();
  return [
    {
      label: 'Add a node here',
      icon: Plus,
      hint: 'double-click',
      onSelect: afterMenu(() => commands.add(at)),
    },
    {
      label: 'Add a frame here',
      icon: Frame,
      shortcut: 'f',
      onSelect: afterMenu(() => rename(commands.addFrame([], at))),
    },
    { type: 'separator' },
    arrangeEntry(context),
    ...(hidden > 0
      ? [
          {
            label: `Show ${plural(hidden, 'hidden line')}`,
            icon: Eye,
            onSelect: () => commands.showHidden(),
          },
        ]
      : []),
    { label: 'Fit to screen', icon: Maximize, shortcut: 'shift+1', onSelect: () => commands.fit() },
    { type: 'separator' },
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
      label: 'Always show the words of lines',
      checked: boardLabels === 'always',
      onSelect: () => setPreferences({ boardLabels: boardLabels === 'always' ? 'auto' : 'always' }),
    },
    {
      label: 'Show overview map',
      checked: boardMinimap,
      onSelect: () => setPreferences({ boardMinimap: !boardMinimap }),
    },
  ];
}
