import { lazy, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { persistence, redo, undo } from '@/data';
import { AccessDialog } from '@/features/account';
import { useAiClients } from '@/features/ai-access';
import { DrawingHost, useOpenDrawing } from '@/features/drawings';
import { HistoryHost } from '@/features/history';
import { openNewConcept, openNewQuestion } from '@/features/knowledge';
import { routes, usePeek } from '@/navigation';
import { handOverInput } from '@/shared/lib/waiting-input';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { OverlayHost } from '@/shared/ui/OverlayHost';
import { toastUndo } from '@/shared/ui/toast';
import CommandPalette from '../command-palette/CommandPalette';
import { PeekPanel } from './PeekPanel';
import { SaveErrorBar } from './SaveIndicator';
import { toggleSidebar, useDialogs } from './shell-store';
import { Sidebar } from './Sidebar';

const ShortcutsDialog = lazy(() =>
  import('./ShortcutsDialog').then((module) => ({ default: module.ShortcutsDialog })),
);

/** The frame around every page: navigation, the current page, and the side panel. */
export function AppShell() {
  const dialog = useDialogs((state) => state.open);
  const closeDialog = () => useDialogs.setState({ open: null });
  const isDrawing = useOpenDrawing((state) => state.id !== null);
  useGlobalShortcuts();
  useAiClients();

  return (
    <>
      <div className="flex h-full" inert={isDrawing}>
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <main className="flex min-w-0 flex-1 flex-col">
              <Outlet />
            </main>
            <PeekPanel />
          </div>
          {/* Below the page: above it, the text would move away while the user is writing. */}
          <SaveErrorBar />
        </div>
      </div>
      <DrawingHost notice={<SaveErrorBar />} />
      <OverlayHost />
      <HistoryHost />
      <AccessDialog />
      <ErrorBoundary inDialog onClose={closeDialog}>
        {/* Never loaded on demand: what is typed until it appears would end up in the document behind it. */}
        {dialog === 'palette' && <CommandPalette onClose={closeDialog} />}
        <Suspense>{dialog === 'shortcuts' && <ShortcutsDialog onClose={closeDialog} />}</Suspense>
      </ErrorBoundary>
    </>
  );
}

/** Available on every page. A page may use the same keys for something more specific. */
function useGlobalShortcuts(): void {
  const navigate = useNavigate();
  const { open } = usePeek();
  const fallback = { isFallback: true };
  useShortcut(SHORTCUTS.search.keys, () => useDialogs.setState({ open: 'palette' }), {
    ...fallback,
    inInputs: true,
  });
  useShortcut(SHORTCUTS.toggleSidebar.keys, toggleSidebar, { ...fallback, inInputs: true });
  const saveNow = () => {
    handOverInput();
    void persistence.flush();
  };
  useShortcut(SHORTCUTS.save.keys, saveNow, { ...fallback, inInputs: true });
  useShortcut(SHORTCUTS.help.keys, () => useDialogs.setState({ open: 'shortcuts' }), fallback);
  useShortcut(SHORTCUTS.undo.keys, () => toastUndo('undone', undo()), fallback);
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => toastUndo('redone', redo()), fallback);
  useShortcut(
    SHORTCUTS.newConcept.keys,
    () => openNewConcept({ open: (id) => open({ type: 'concept', id }) }),
    fallback,
  );
  useShortcut(
    SHORTCUTS.newQuestion.keys,
    () => openNewQuestion({ open: (id) => open({ type: 'question', id }) }),
    fallback,
  );
  useShortcut(SHORTCUTS.goKnowledge.keys, () => void navigate(routes.knowledge), fallback);
  useShortcut(SHORTCUTS.goQuestions.keys, () => void navigate(routes.questions), fallback);
  useShortcut(SHORTCUTS.goBoards.keys, () => void navigate(routes.boards), fallback);
  useShortcut(SHORTCUTS.goRevision.keys, () => void navigate(routes.revision), fallback);
  useShortcut(SHORTCUTS.goSettings.keys, () => void navigate(routes.settings()), fallback);
}
