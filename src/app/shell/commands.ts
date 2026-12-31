import {
  ArrowLeftRight,
  Bot,
  Globe,
  Keyboard,
  LayoutTemplate,
  Moon,
  PanelLeft,
  Plus,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { useWiki } from '@/data';
import { articleTemplates, articleTitle, type SubpageScope } from '@/domain';
import { DRAFT_ACTIONS } from '@/features/draft';
import { openNewConcept, openNewQuestion } from '@/features/knowledge';
import { createArticle, createFromTemplate } from '@/features/wiki';
import { routes, usePeek } from '@/navigation';
import { HAS_QUESTIONS, IS_WIKI, SPACE } from '@/shared/config/space';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { MAIN_PAGES, OTHER_PAGES } from './pages';
import { toggleSidebar, useDialogs } from './shell-store';
import { useCurrentSubpage } from './SubpageLinks';
import { switchWorkspace, VIA_DRAFT_KEYS, VIA_WIKI_KEYS, WORKSPACES } from './switch-workspace';

export interface Command {
  id: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  /** The shortcut also works while something is being typed. */
  whileTyping?: boolean;
  run: () => void;
}

/** What can be done on every page. The command palette lists it, and the shell listens to the shortcuts. */
export function useCommands(): Command[] {
  const navigate = useNavigate();
  const { open } = usePeek();
  const theme = useResolvedTheme();
  const subpage = useCurrentSubpage();
  const onThisPage = subpage ? [subpage.id] : [];
  // Only the Wiki has articles.
  const templates = articleTemplates(useWiki((state) => state.articles));
  /** What is created goes onto the page that is shown, if it can be there. */
  const onPage = (scope: SubpageScope) => (subpage?.scope === scope ? subpage.id : undefined);
  return [
    {
      id: 'new-concept',
      label: IS_WIKI ? 'New wiki' : 'New concept',
      icon: Plus,
      shortcut: SHORTCUTS.newConcept.keys,
      run: () =>
        IS_WIKI
          ? createArticle(navigate, onThisPage)
          : openNewConcept({
              subpageId: onPage('concepts'),
              open: (id) => open({ type: 'concept', id }),
            }),
    },
    ...templates.map((template) => ({
      id: `new-from-${template.id}`,
      label: `New wiki from “${articleTitle(template)}”`,
      icon: LayoutTemplate,
      run: () => void createFromTemplate(template, navigate, onThisPage),
    })),
    ...(HAS_QUESTIONS
      ? [
          {
            id: 'new-question',
            label: 'New question',
            icon: Plus,
            shortcut: SHORTCUTS.newQuestion.keys,
            run: () =>
              openNewQuestion({
                subpageId: onPage('questions'),
                open: (id) => open({ type: 'question', id }),
              }),
          },
        ]
      : []),
    ...[...MAIN_PAGES, ...OTHER_PAGES].map(({ path, command, icon, shortcut }) => ({
      id: path,
      label: command,
      icon,
      shortcut,
      run: () => void navigate(path),
    })),
    {
      id: 'switch-workspace',
      label: `Go to ${WORKSPACES[VIA_DRAFT_KEYS].name}`,
      icon: ArrowLeftRight,
      shortcut: SHORTCUTS.switchWorkspace.keys,
      run: () => void switchWorkspace(VIA_DRAFT_KEYS),
    },
    {
      id: 'go-wiki',
      label: `Go to ${WORKSPACES[VIA_WIKI_KEYS].name}`,
      icon: ArrowLeftRight,
      shortcut: SHORTCUTS.goWiki.keys,
      run: () => void switchWorkspace(VIA_WIKI_KEYS),
    },
    {
      id: 'go-render',
      label: `Go to ${WORKSPACES.render.name}`,
      icon: Globe,
      shortcut: SHORTCUTS.goRender.keys,
      run: () => void switchWorkspace('render'),
    },
    ...(SPACE === 'draft'
      ? DRAFT_ACTIONS.map(({ id, label, icon, run }) => ({
          id,
          label,
          icon,
          run: () => void run(),
        }))
      : []),
    ...(IS_WIKI
      ? []
      : [
          {
            id: 'ai-access',
            label: 'Open AI access',
            icon: Bot,
            run: () => void navigate(routes.settings('ai')),
          },
        ]),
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
      whileTyping: true,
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
}
