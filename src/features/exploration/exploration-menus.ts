import { Compass, EyeOff, Maximize, Network, PanelRight, RotateCcw, Spline } from 'lucide-react';
import { useEntities } from '@/data';
import type { Id } from '@/domain';
import { conceptMenu } from '@/features/concepts';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';

export interface ExplorationCommands {
  open: (conceptId: Id) => void;
  exploreFrom: (conceptId: Id) => void;
  expand: (conceptId: Id) => void;
  collapse: (conceptId: Id) => void;
  hide: (conceptIds: readonly Id[]) => void;
  drawLine: (conceptId: Id) => void;
  reset: () => void;
  fit: () => void;
}

interface NodeState {
  conceptId: Id;
  isCenter: boolean;
  isExpanded: boolean;
  /** Connected concepts that are not visible. */
  hiddenCount: number;
}

/** What is done with a concept in this picture, and below it what is done with it everywhere. */
export function exploredMenu(
  { conceptId, isCenter, isExpanded, hiddenCount }: NodeState,
  commands: ExplorationCommands,
  anchor: PopupAnchor,
): MenuEntry[] {
  const concept = useEntities.getState().concepts.get(conceptId);
  if (!concept) return [];
  return [
    {
      label: 'Open its page',
      icon: PanelRight,
      shortcut: SHORTCUTS.graphOpen.keys,
      onSelect: () => commands.open(conceptId),
    },
    {
      label: 'Explore from here',
      icon: Compass,
      shortcut: SHORTCUTS.explore.keys,
      disabled: isCenter,
      onSelect: () => commands.exploreFrom(conceptId),
    },
    isExpanded
      ? {
          label: 'Collapse lines',
          icon: Network,
          onSelect: () => commands.collapse(conceptId),
        }
      : {
          label: 'Expand lines',
          icon: Network,
          hint: hiddenCount > 0 ? `${hiddenCount} more` : 'none hidden',
          disabled: hiddenCount === 0,
          onSelect: () => commands.expand(conceptId),
        },
    {
      label: 'Hide',
      icon: EyeOff,
      shortcut: SHORTCUTS.exploreHide.keys,
      disabled: isCenter,
      onSelect: () => commands.hide([conceptId]),
    },
    {
      label: 'Draw a line to…',
      icon: Spline,
      shortcut: SHORTCUTS.exploreLine.keys,
      onSelect: () => commands.drawLine(conceptId),
    },
    { type: 'separator' },
    ...conceptMenu(concept, { anchor, isExplored: true }),
  ];
}

export const canvasMenu = (commands: ExplorationCommands): MenuEntry[] => [
  {
    label: 'Fit to screen',
    icon: Maximize,
    shortcut: SHORTCUTS.graphFit.keys,
    onSelect: commands.fit,
  },
  { label: 'Start over', icon: RotateCcw, onSelect: commands.reset },
];
