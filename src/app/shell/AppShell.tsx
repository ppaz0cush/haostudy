import { lazy, Suspense } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { APP_SCOPE, persistence, redo, undo } from '@/data';
import { AccessDialog } from '@/features/account';
import { DeletionHost } from '@/features/concepts';
import { useOpenDiagram } from '@/features/documents';
import { CleanUpDialog } from '@/features/draft';
import { DrawingHost, useOpenDrawing } from '@/features/drawings';
import { HistoryHost } from '@/features/history';
import { NoteHost } from '@/features/notes';
import { useOpenTab } from '@/features/open-tab';
import { DiagramHost, useIsAlone } from '@/features/reading';
import { useConnectedRouter } from '@/navigation';
import { IS_NEW, SPACE } from '@/shared/config/space';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { OverlayHost } from '@/shared/ui/OverlayHost';
import { toastUndo } from '@/shared/ui/toast';
import CommandPalette from '../command-palette/CommandPalette';
import { useCommands, type Command } from './commands';
import { PeekPanel } from './PeekPanel';
import { SaveErrorBar } from './SaveIndicator';
import { useDialogs } from './shell-store';
import { Sidebar } from './Sidebar';

const ShortcutsDialog = lazy(() =>
  import('./ShortcutsDialog').then((module) => ({ default: module.ShortcutsDialog })),
);

/** Boards have it as well, and nobody needs them for the first page. */
const loadMapSupport = () =>
  import('@/features/boards/pages').then(({ createMapSupport }) =>
    createMapSupport({ topicIds: [], scope: APP_SCOPE }),
  );

/** The frame around every page: navigation, the current page, and the side panel. */
export function AppShell() {
  const dialog = useDialogs((state) => state.open);
  const closeDialog = () => useDialogs.setState({ open: null });
  const isDrawing = useOpenDrawing((state) => state.id !== null);
  const isDiagramOpen = useOpenDiagram((state) => state.open !== null);
  const isAlone = useIsAlone();
  useConnectedRouter();
  useGlobalShortcuts();
  useOpenTab();

  return (
    <>
      <CommandShortcuts />
      <div className="flex h-full" inert={isDrawing || isDiagramOpen}>
        {!isAlone && <Sidebar />}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            <main className="flex min-w-0 flex-1 flex-col">
              <Outlet />
            </main>
            {!(IS_NEW && isDrawing) && <PeekPanel />}
          </div>
          {/* Below the page: above it, the text would move away while the user is writing. */}
          <SaveErrorBar />
        </div>
      </div>
      <DiagramHost notice={<SaveErrorBar />} />
      <DrawingHost
        notice={<SaveErrorBar />}
        loadMapSupport={loadMapSupport}
        // In Tech and Life, the drawing that leads to a concept stays visible beside it.
        beside={IS_NEW && <PeekPanel />}
      />
      <NoteHost />
      <OverlayHost />
      <HistoryHost />
      {IS_NEW && <DeletionHost />}
      {SPACE === 'draft' && <CleanUpDialog />}
      <AccessDialog />
      <ErrorBoundary inDialog onClose={closeDialog}>
        {/* Never loaded on demand: what is typed until it appears would end up in the document behind it. */}
        {dialog === 'palette' && <CommandPalette onClose={closeDialog} />}
        <Suspense>{dialog === 'shortcuts' && <ShortcutsDialog onClose={closeDialog} />}</Suspense>
      </ErrorBoundary>
    </>
  );
}

const fallback = { isFallback: true };

/** Available on every page. A page may use the same keys for something more specific. */
function useGlobalShortcuts(): void {
  useShortcut(SHORTCUTS.search.keys, () => useDialogs.setState({ open: 'palette' }), {
    ...fallback,
    inInputs: true,
  });
  useShortcut(SHORTCUTS.save.keys, () => void persistence.flush(), { ...fallback, inInputs: true });
  useShortcut(SHORTCUTS.undo.keys, () => toastUndo('undone', undo()), fallback);
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => toastUndo('redone', redo()), fallback);
  // The browser does the same, but not where something else takes these keys, such as a drawing.
  const navigate = useNavigate();
  const everywhere = { ...fallback, inInputs: true };
  useShortcut(SHORTCUTS.pageBack.keys, () => void navigate(-1), everywhere);
  useShortcut(SHORTCUTS.pageForward.keys, () => void navigate(1), everywhere);
}

function CommandShortcuts() {
  return useCommands().map(
    ({ id, shortcut, run, whileTyping }) =>
      shortcut && <CommandShortcut key={id} keys={shortcut} run={run} whileTyping={whileTyping} />,
  );
}

function CommandShortcut({
  keys,
  run,
  whileTyping,
}: Pick<Command, 'run' | 'whileTyping'> & { keys: string }) {
  useShortcut(keys, run, { ...fallback, inInputs: whileTyping });
  return null;
}
