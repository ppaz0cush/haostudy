import { StrictMode, useEffect, useState } from 'react';
import { readAccount, SignedOutError, useAccess } from '@/data';
import { findRenderPage, isOutdated, loadRenderPages, useRender } from '@/data/render';
import { BASES } from '@/domain';
import { AccessDialog, SignInForm } from '@/features/account';
import { PageList } from '@/features/render';
import { RENDER_PATH, renderPageIn } from '@/shared/config/space';
import { useApplyPreferences } from '@/shared/preferences';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import { reasonOf } from '@/shared/lib/format';
import { OverlayHost } from '@/shared/ui/OverlayHost';
import { StartPanel } from '@/shared/ui/StartPanel';
import { Toaster } from '@/shared/ui/Toaster';
import { TooltipProvider } from '@/shared/ui/Tooltip';
import { OTHER_SPACE, switchWorkspace } from '../shell/switch-workspace';
import { WorkspaceSwitcher } from '../shell/WorkspaceSwitcher';

/** What keeps the list or a page from being shown. */
type Obstacle =
  | { type: 'signed-out' }
  | { type: 'no-password' }
  | { type: 'no-page' }
  | { type: 'error'; reason: string };

async function findObstacle(start: () => Promise<void>): Promise<Obstacle | null> {
  try {
    await start();
    return null;
  } catch (error) {
    if (isOutdated(error)) return { type: 'no-page' };
    if (!(error instanceof SignedOutError)) return { type: 'error', reason: reasonOf(error) };
  }
  // It has a screen of its own here.
  useAccess.setState({ problem: null });
  try {
    return { type: (await readAccount()).password ? 'signed-out' : 'no-password' };
  } catch (error) {
    return { type: 'error', reason: reasonOf(error) };
  }
}

/** Render has a page of its own (`render.html`). It starts nothing of the workspaces, and only shares the sign-in and the look with them. */
export function RenderRoot() {
  useApplyPreferences();
  return (
    <StrictMode>
      <TooltipProvider delay={450}>
        <Start />
        <OverlayHost />
        <AccessDialog />
        <Toaster />
      </TooltipProvider>
    </StrictMode>
  );
}

/** The page that this tab is there for (`toRenderPage`). Null for the list. */
const ASKED = renderPageIn(window.location.hash);
/** Goes on to it, and takes the place of this page in the history of the tab. */
const openAsked = async (page: string): Promise<void> =>
  window.location.replace(await findRenderPage(page));
const begin = (): Promise<Obstacle | null> =>
  findObstacle(ASKED === null ? loadRenderPages : () => openAsked(ASKED));

function Start() {
  const { pages, concepts } = useRender();
  const [obstacle, setObstacle] = useState<Obstacle | null>(null);
  useEffect(() => {
    void begin().then(setObstacle);
    // Somebody has put another address into this window.
    const look = () => renderPageIn(window.location.hash) !== null && window.location.reload();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);
  const start = () => {
    setObstacle(null);
    void begin().then(setObstacle);
  };
  useShortcut(SHORTCUTS.switchWorkspace.keys, () => void switchWorkspace(OTHER_SPACE));
  useShortcut(SHORTCUTS.goRender.keys, () => void switchWorkspace(OTHER_SPACE));

  if (pages) return <PageList pages={pages} concepts={concepts} switcher={<WorkspaceSwitcher />} />;
  switch (obstacle?.type) {
    case 'signed-out':
      return (
        <StartPanel title="Sign in to HaoStudy">
          <SignInForm onSignedIn={start} />
        </StartPanel>
      );
    case 'no-password':
      return (
        <StartPanel title="HaoStudy has no password yet">
          <a href={BASES.tech.pages} className="text-accent hover:underline">
            Open HaoStudy and choose one
          </a>
        </StartPanel>
      );
    case 'no-page':
      return (
        <StartPanel title="There is no page with this link any more">
          <a href={RENDER_PATH} className="text-accent hover:underline">
            See all pages
          </a>
        </StartPanel>
      );
    case 'error':
      return (
        <main className="flex h-full items-center justify-center">
          <LoadProblem reason={obstacle.reason} onRetry={start} />
        </main>
      );
    case undefined:
      return (
        <Loading
          label={ASKED === null ? 'Opening Render…' : 'Opening the page…'}
          className="h-full"
        />
      );
  }
}
