import {
  BookOpen,
  Bot,
  GraduationCap,
  MessageCircleQuestion,
  Settings,
  Trash2,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { SubpageScope } from '@/domain';
import { routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';

export interface AppPage {
  path: string;
  label: string;
  /** What it is called in the command palette. */
  command: string;
  icon: LucideIcon;
  shortcut?: string;
  /** What it lists, if the user can put pages into it. */
  scope?: SubpageScope;
}

/** The pages that the sidebar, the command palette and the shortcuts lead to, in this order. */
export const MAIN_PAGES: readonly AppPage[] = [
  {
    path: routes.knowledge,
    scope: 'concepts',
    label: 'Knowledge',
    command: 'Go to Knowledge',
    icon: BookOpen,
    shortcut: SHORTCUTS.goKnowledge.keys,
  },
  {
    path: routes.questions,
    scope: 'questions',
    label: 'Questions',
    command: 'Go to Questions',
    icon: MessageCircleQuestion,
    shortcut: SHORTCUTS.goQuestions.keys,
  },
  {
    path: routes.boards,
    scope: 'boards',
    label: 'Boards',
    command: 'Go to Boards',
    icon: Workflow,
    shortcut: SHORTCUTS.goBoards.keys,
  },
  {
    path: routes.revision,
    label: 'Revision',
    command: 'Start a revision session',
    icon: GraduationCap,
    shortcut: SHORTCUTS.goRevision.keys,
  },
];

/** At the bottom of the sidebar, as icons. */
export const OTHER_PAGES: readonly AppPage[] = [
  { path: routes.aiActivity(), label: 'AI activity', command: 'Open AI activity', icon: Bot },
  { path: routes.trash, label: 'Trash', command: 'Open trash', icon: Trash2 },
  {
    path: routes.settings(),
    label: 'Settings',
    command: 'Open settings',
    icon: Settings,
    shortcut: SHORTCUTS.goSettings.keys,
  },
];
