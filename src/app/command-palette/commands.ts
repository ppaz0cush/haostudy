import {
  BookOpen,
  GraduationCap,
  Keyboard,
  MessageCircleQuestion,
  Moon,
  PanelLeft,
  Plus,
  Settings,
  Sun,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { openNewConcept, openNewQuestion } from '@/features/knowledge';
import { routes, usePeek } from '@/navigation';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { toggleSidebar, useDialogs } from '../shell/shell-store';
import type { Result } from './ResultRow';

export function useCommands(): Result[] {
  const navigate = useNavigate();
  const { open } = usePeek();
  const theme = useResolvedTheme();
  const visit = (path: string) => () => void navigate(path);
  const commands: Omit<Result, 'group'>[] = [
    {
      id: 'new-concept',
      label: 'New concept',
      icon: Plus,
      shortcut: SHORTCUTS.newConcept.keys,
      run: () => openNewConcept({ open: (id) => open({ type: 'concept', id }) }),
    },
    {
      id: 'new-question',
      label: 'New question',
      icon: Plus,
      shortcut: SHORTCUTS.newQuestion.keys,
      run: () => openNewQuestion({ open: (id) => open({ type: 'question', id }) }),
    },
    {
      id: 'go-knowledge',
      label: 'Go to Knowledge',
      icon: BookOpen,
      shortcut: SHORTCUTS.goKnowledge.keys,
      run: visit(routes.knowledge),
    },
    {
      id: 'go-questions',
      label: 'Go to Questions',
      icon: MessageCircleQuestion,
      shortcut: SHORTCUTS.goQuestions.keys,
      run: visit(routes.questions),
    },
    {
      id: 'go-boards',
      label: 'Go to Boards',
      icon: Workflow,
      shortcut: SHORTCUTS.goBoards.keys,
      run: visit(routes.boards),
    },
    {
      id: 'go-revision',
      label: 'Start a revision session',
      icon: GraduationCap,
      shortcut: SHORTCUTS.goRevision.keys,
      run: visit(routes.revision),
    },
    {
      id: 'go-trash',
      label: 'Open trash',
      icon: Trash2,
      run: visit(routes.trash),
    },
    {
      id: 'go-settings',
      label: 'Open settings',
      icon: Settings,
      shortcut: SHORTCUTS.goSettings.keys,
      run: visit(routes.settings()),
    },
    {
      id: 'theme',
      label: theme === 'dark' ? 'Use light theme' : 'Use dark theme',
      icon: theme === 'dark' ? Sun : Moon,
      run: () => setPreferences({ theme: theme === 'dark' ? 'light' : 'dark' }),
    },
    {
      id: 'sidebar',
      label: 'Toggle sidebar',
      icon: PanelLeft,
      shortcut: SHORTCUTS.toggleSidebar.keys,
      run: toggleSidebar,
    },
    {
      id: 'shortcuts',
      label: 'Keyboard shortcuts',
      icon: Keyboard,
      shortcut: SHORTCUTS.help.keys,
      run: () => useDialogs.setState({ open: 'shortcuts' }),
    },
  ];
  return commands.map((command) => ({ ...command, group: 'Commands' }));
}
