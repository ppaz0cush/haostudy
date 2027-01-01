import {
  BookOpen,
  BookText,
  Bot,
  Folder,
  GraduationCap,
  MessageCircleQuestion,
  Settings,
  Trash2,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { Space, SubpageScope } from '@/domain';
import { routes } from '@/navigation';
import { SPACE } from '@/shared/config/space';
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

const KNOWLEDGE: AppPage = {
  path: routes.knowledge,
  scope: 'concepts',
  label: 'Knowledge',
  command: 'Go to Knowledge',
  icon: BookOpen,
  shortcut: SHORTCUTS.goKnowledge.keys,
};
const QUESTIONS: AppPage = {
  path: routes.questions,
  scope: 'questions',
  label: 'Questions',
  command: 'Go to Questions',
  icon: MessageCircleQuestion,
  shortcut: SHORTCUTS.goQuestions.keys,
};
const BOARDS: AppPage = {
  path: routes.boards,
  scope: 'boards',
  label: 'Boards',
  command: 'Go to Boards',
  icon: Workflow,
  shortcut: SHORTCUTS.goBoards.keys,
};
const REVISION: AppPage = {
  path: routes.revision,
  label: 'Revision',
  command: 'Start a revision session',
  icon: GraduationCap,
  shortcut: SHORTCUTS.goRevision.keys,
};
const WIKI: AppPage = { ...KNOWLEDGE, label: 'Wiki', command: 'Go to Wiki', icon: BookText };

/** The folders of the user, which the sidebar shows by itself (`features/tables`). */
const START: AppPage = {
  path: routes.start,
  label: 'Everything',
  command: 'Show everything',
  icon: Folder,
};

const PAGES: Readonly<Record<Space, readonly [AppPage, ...AppPage[]]>> = {
  main: [KNOWLEDGE, QUESTIONS, BOARDS, REVISION],
  // He mostly works with boards there.
  draft: [BOARDS, KNOWLEDGE],
  wiki: [WIKI],
  tech: [START],
  life: [START],
};
/** What the sidebar, the command palette and the shortcuts lead to, in this order. */
export const MAIN_PAGES = PAGES[SPACE];
/** Where a workspace opens, unless this tab was somewhere in it already. */
export const START_PAGE = MAIN_PAGES[0];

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
