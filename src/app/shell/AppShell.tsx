import { lazy, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { openNewConcept } from '@/features/knowledge';
import { routes, usePeek } from '@/navigation';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { OverlayHost } from '@/shared/ui/OverlayHost';
import { PeekPanel } from './PeekPanel';
import { SaveErrorBar } from './SaveIndicator';
import { toggleSidebar, useDialogs } from './shell-store';
import { Sidebar } from './Sidebar';

const CommandPalette = lazy(() => import('../command-palette/CommandPalette'));
const ShortcutsDialog = lazy(() =>
  import('./ShortcutsDialog').then((module) => ({ default: module.ShortcutsDialog })),
);

/** The frame around every page: navigation, the current page, and the side panel. */
export function AppShell() {
  const dialog = useDialogs((state) => state.open);
  const closeDialog = () => useDialogs.setState({ open: null });
  useGlobalShortcuts();

  return (
    <>
      <div className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <SaveErrorBar />
          <div className="flex min-h-0 flex-1">
            <main className="flex min-w-0 flex-1 flex-col">
              <Outlet />
            </main>
            <PeekPanel />
          </div>
        </div>
      </div>
      <OverlayHost />
      <Suspense>
        {dialog === 'palette' && <CommandPalette onClose={closeDialog} />}
        {dialog === 'shortcuts' && <ShortcutsDialog onClose={closeDialog} />}
      </Suspense>
    </>
  );
}

function useGlobalShortcuts(): void {
  const navigate = useNavigate();
  const { open } = usePeek();
  useShortcut(SHORTCUTS.search.keys, () => useDialogs.setState({ open: 'palette' }), {
    inInputs: true,
  });
  useShortcut(SHORTCUTS.help.keys, () => useDialogs.setState({ open: 'shortcuts' }));
  useShortcut(SHORTCUTS.toggleSidebar.keys, toggleSidebar, { inInputs: true });
  useShortcut(SHORTCUTS.newConcept.keys, () =>
    openNewConcept({ open: (id) => open({ type: 'concept', id }) }),
  );
  useShortcut(SHORTCUTS.goKnowledge.keys, () => void navigate(routes.knowledge));
  useShortcut(SHORTCUTS.goQuestions.keys, () => void navigate(routes.questions));
  useShortcut(SHORTCUTS.goBoards.keys, () => void navigate(routes.boards));
  useShortcut(SHORTCUTS.goRevision.keys, () => void navigate(routes.revision));
  useShortcut(SHORTCUTS.goSettings.keys, () => void navigate(routes.settings()));
}
