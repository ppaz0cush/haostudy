import {
  ArrowLeftRight,
  BookOpen,
  Bot,
  Folder,
  GraduationCap,
  Settings,
  Trash2,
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
import { goTo, routes } from '@/navigation';
import { IS_PRACTICED } from '@/shared/config/space';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { Command } from './commands';
import {
  OTHER_NEW_SPACE,
  switchWorkspace,
  VIA_WIKI_KEYS,
  WORKSPACES,
} from './switch-workspace';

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

/** What can be done from everywhere in Tech and Life, in addition to what all workspaces have. Folders are found by their names like everything else. */
export function useCommandsOfSpace(): Command[] {
  const view = useOpenTableView();
  const tableViews = useEntities((state) => state.tableViews);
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

  const page = (path: string, label: string, icon: LucideIcon, shortcut?: string): Command => ({
    id: path,
    label,
    icon,
    ...(shortcut && { shortcut }),
    run: () => goTo(path),
  });
  const workspace = (
    space: keyof typeof WORKSPACES,
    more: Pick<Command, 'shortcut' | 'isHidden'> = {},
  ): Command => ({
    id: `go-${space}`,
    label: `Go to ${WORKSPACES[space].name}`,
    icon: ArrowLeftRight,
    ...more,
    run: () => void switchWorkspace(space),
  });
  return [
    ...create,
    ...practice,
    page(routes.start, 'Go to the last folder', Folder),
    page(routes.aiActivity(), 'Open AI activity', Bot),
    page(routes.trash, 'Open trash', Trash2),
    page(routes.settings(), 'Open settings', Settings, SHORTCUTS.goSettings.keys),
    page(routes.settings('how-it-works'), 'How it works', BookOpen),
    workspace(OTHER_NEW_SPACE, { shortcut: SHORTCUTS.switchWorkspace.keys }),
    workspace(VIA_WIKI_KEYS, { shortcut: SHORTCUTS.goWiki.keys }),
    workspace('main'),
    workspace('draft'),
  ];
}
