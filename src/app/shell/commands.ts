import {
  ArrowLeftRight,
  BookOpen,
  Bot,
  Compass,
  Globe,
  GraduationCap,
  Keyboard,
  Moon,
  PanelLeft,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useMatch, useSearchParams } from 'react-router';
import { currentUses, selectAdjacency, useEntities } from '@/data';
import {
  filterTable,
  givenByFilter,
  IDEA_TYPE_ID,
  onOneLine,
  QUESTION_TYPE_ID,
  type TableContext,
  type TableView,
} from '@/domain';
import { NEW_ENTRIES } from '@/features/concepts';
import { startPractice } from '@/features/practice';
import { goTo, routes, usePeek } from '@/navigation';
import { IS_PRACTICED } from '@/shared/config/space';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { FOLDERS, OTHER_PAGES } from './pages';
import { toggleSidebar, useDialogs } from './shell-store';
import { OTHER_SPACE, switchWorkspace, WORKSPACES } from './switch-workspace';

export interface Command {
  id: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  /** The shortcut also works while something is being typed. */
  whileTyping?: boolean;
  /** Only found by its words, and not in the list of all commands. */
  isHidden?: boolean;
  run: () => void;
}

/** The table view that is open: the one that the address names, or the first one of the folder. */
function useOpenTableView(): TableView | undefined {
  const folderId = useMatch('/folders/:id')?.params.id;
  const viewId = useSearchParams()[0].get('view');
  return useEntities(({ tableViews }) => {
    if (!folderId) return undefined;
    const views = [...tableViews.values()].filter((view) => view.folderId === folderId);
    return (
      views.find(({ id }) => id === viewId) ?? views.toSorted((a, b) => a.order - b.order).at(0)
    );
  });
}

/** What filters ask, as it is at this moment. */
function tableContext(): TableContext {
  const state = useEntities.getState();
  const lines = selectAdjacency(state);
  return {
    ...state,
    ...currentUses(),
    connectedWith: (id) => (lines.get(id) ?? []).map(({ otherId }) => otherId),
    now: Date.now(),
  };
}

/** Where a popup stands that no button has opened: where the search was a moment ago. */
const inTheMiddle = () => ({ x: window.innerWidth / 2 - 180, y: window.innerHeight * 0.16 });

const KEYS: Readonly<Record<string, string>> = {
  [IDEA_TYPE_ID]: SHORTCUTS.newConcept.keys,
  [QUESTION_TYPE_ID]: SHORTCUTS.newQuestion.keys,
};

/** “New knowledge graph”, but “New Excalidraw”, which is a name. */
const nameOfEntry = (id: string, label: string): string => {
  if (id === IDEA_TYPE_ID) return 'New concept';
  return `New ${label === 'Excalidraw' ? label : label.toLowerCase()}`;
};

/** The concept that is shown: the one in the side panel, or else the one that fills the window. */
function useOpenConcept() {
  const pageOf = useMatch('/concepts/:id')?.params.id;
  const beside = usePeek().target?.id;
  return useEntities(({ concepts }) => concepts.get(beside ?? pageOf ?? ''));
}

/**
 * What can be done on every page. The command palette lists it, and the shell listens to the shortcuts. Folders are found by their names like everything else.
 */
export function useCommands(): Command[] {
  const view = useOpenTableView();
  const tableViews = useEntities((state) => state.tableViews);
  const concept = useOpenConcept();
  const theme = useResolvedTheme();
  /** A new concept appears in the table view that is open. */
  const given = () => (view ? givenByFilter(view.filter, tableContext()) : {});
  const create = NEW_ENTRIES.all().map(({ id, label, icon, start }) => ({
    id: `new-${id}`,
    label: nameOfEntry(id, label),
    icon,
    ...(KEYS[id] && { shortcut: KEYS[id] }),
    run: () => start(inTheMiddle(), given()),
  }));

  const practice = (IS_PRACTICED ? [...tableViews.values()] : []).map((one) => ({
    id: `practice-${one.id}`,
    label: `Practice “${onOneLine(one.name)}”`,
    icon: GraduationCap,
    // That of every other table view is found by its name.
    isHidden: one.id !== view?.id,
    run: () => {
      const context = tableContext();
      const concepts = filterTable(useEntities.getState().concepts.values(), one.filter, context);
      startPractice(
        one.name,
        concepts.map(({ id }) => id),
        one.practiceOrder,
      );
    },
  }));

  return [
    ...create,
    ...practice,
    ...(concept
      ? [
          {
            id: 'explore',
            label: `Explore “${onOneLine(concept.title)}”`,
            icon: Compass,
            run: () => goTo(routes.explore(concept.id)),
          },
        ]
      : []),
    ...[FOLDERS, ...OTHER_PAGES].map(({ path, command, icon, shortcut }) => ({
      id: path,
      label: command,
      icon,
      ...(shortcut && { shortcut }),
      run: () => goTo(path),
    })),
    {
      id: 'how-it-works',
      label: 'How it works',
      icon: BookOpen,
      run: () => goTo(routes.settings('how-it-works')),
    },
    {
      id: 'ai-access',
      label: 'Open AI access',
      icon: Bot,
      run: () => goTo(routes.settings('ai')),
    },
    {
      id: 'switch-workspace',
      label: `Go to ${WORKSPACES[OTHER_SPACE].name}`,
      icon: ArrowLeftRight,
      shortcut: SHORTCUTS.switchWorkspace.keys,
      run: () => void switchWorkspace(OTHER_SPACE),
    },
    {
      id: 'go-render',
      label: `Go to ${WORKSPACES.render.name}`,
      icon: Globe,
      shortcut: SHORTCUTS.goRender.keys,
      run: () => void switchWorkspace('render'),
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
