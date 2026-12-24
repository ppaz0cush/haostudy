import {
  CircleHelp,
  Compass,
  CopyPlus,
  ExternalLink,
  EyeOff,
  Lightbulb,
  Maximize,
  Network,
  PanelRight,
  RotateCcw,
  Spline,
  Workflow,
} from 'lucide-react';
import { selectNodesByConcept, selectQuestionsByConcept, useEntities } from '@/data';
import type { Id } from '@/domain';
import { routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry } from '@/shared/ui/menu-types';

export interface ExplorationCommands {
  open: (conceptId: Id) => void;
  openQuestions: (conceptId: Id) => void;
  exploreFrom: (conceptId: Id) => void;
  expand: (conceptId: Id) => void;
  collapse: (conceptId: Id) => void;
  hide: (conceptIds: readonly Id[]) => void;
  connect: (conceptId: Id) => void;
  addToBoard: (conceptId: Id) => void;
  showBoard: (boardId: Id, conceptId: Id) => void;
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

export function conceptNodeMenu(
  { conceptId, isCenter, isExpanded, hiddenCount }: NodeState,
  commands: ExplorationCommands,
): MenuEntry[] {
  const state = useEntities.getState();
  const questions = selectQuestionsByConcept(state).get(conceptId)?.length ?? 0;
  const boards = (selectNodesByConcept(state).get(conceptId) ?? []).flatMap(
    (node) => state.boards.get(node.boardId) ?? [],
  );
  return [
    {
      label: 'Open knowledge',
      icon: PanelRight,
      shortcut: SHORTCUTS.tableOpen.keys,
      onSelect: () => commands.open(conceptId),
    },
    {
      label: 'Open in new tab',
      icon: ExternalLink,
      onSelect: () => window.open(routes.concept(conceptId), '_blank'),
    },
    { type: 'separator' },
    {
      label: 'Explore from here',
      icon: Compass,
      shortcut: SHORTCUTS.boardExplore.keys,
      disabled: isCenter,
      onSelect: () => commands.exploreFrom(conceptId),
    },
    isExpanded
      ? {
          label: 'Collapse connections',
          icon: Network,
          onSelect: () => commands.collapse(conceptId),
        }
      : {
          label: 'Expand connections',
          icon: Network,
          hint: hiddenCount > 0 ? `${hiddenCount} more` : 'none hidden',
          disabled: hiddenCount === 0,
          onSelect: () => commands.expand(conceptId),
        },
    {
      label: 'Hide',
      icon: EyeOff,
      shortcut: SHORTCUTS.boardRemove.keys,
      disabled: isCenter,
      onSelect: () => commands.hide([conceptId]),
    },
    { type: 'separator' },
    {
      label: 'Connect to…',
      icon: Spline,
      shortcut: SHORTCUTS.boardConnect.keys,
      onSelect: () => commands.connect(conceptId),
    },
    ...(boards.length > 0
      ? [
          {
            type: 'submenu' as const,
            label: 'Show on board',
            icon: Workflow,
            items: boards.map((board) => ({
              label: board.name,
              onSelect: () => commands.showBoard(board.id, conceptId),
            })),
          },
        ]
      : []),
    { label: 'Add to board…', icon: CopyPlus, onSelect: () => commands.addToBoard(conceptId) },
    {
      label: 'Related questions',
      icon: CircleHelp,
      hint: String(questions),
      disabled: questions === 0,
      onSelect: () => commands.openQuestions(conceptId),
    },
  ];
}

export const questionNodeMenu = (
  questionId: Id,
  commands: Pick<ExplorationCommands, 'open' | 'connect'>,
): MenuEntry[] => [
  {
    label: 'Open question',
    icon: PanelRight,
    shortcut: SHORTCUTS.tableOpen.keys,
    onSelect: () => commands.open(questionId),
  },
  {
    label: 'Open in new tab',
    icon: ExternalLink,
    onSelect: () => window.open(routes.question(questionId), '_blank'),
  },
  { type: 'separator' },
  {
    label: 'Related knowledge…',
    icon: Lightbulb,
    shortcut: SHORTCUTS.boardConnect.keys,
    onSelect: () => commands.connect(questionId),
  },
];

export const canvasMenu = (commands: ExplorationCommands): MenuEntry[] => [
  {
    label: 'Fit to screen',
    icon: Maximize,
    shortcut: SHORTCUTS.boardFit.keys,
    onSelect: commands.fit,
  },
  { label: 'Start over', icon: RotateCcw, onSelect: commands.reset },
];
