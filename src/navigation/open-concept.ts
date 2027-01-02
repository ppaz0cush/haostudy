import { useEffect } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router';
import type { Id } from '@/domain';
import { askAgain, usePageDrawing } from './passage';
import { usePeek } from './peek';
import { routes } from './routes';

interface Router {
  navigate: NavigateFunction;
  peek: ReturnType<typeof usePeek>['open'];
  /** The page that is shown. */
  pathname: string;
  drawing: ReturnType<typeof usePageDrawing>;
}
let connected: Router | null = null;

/** Lets everything in this file reach the router. The shell does it once; a test that needs it does it in its own component. */
export function useConnectedRouter(): void {
  const navigate = useNavigate();
  const { open: peek } = usePeek();
  const { pathname } = useLocation();
  const drawing = usePageDrawing();
  useEffect(() => {
    connected = { navigate, peek, pathname, drawing };
  });
  useEffect(() => () => void (connected = null), []);
}

function router(): Router {
  if (!connected) throw new Error('Nothing can be opened before the app is there');
  return connected;
}

/** Goes to a page of this workspace (`routes`) from where no hook can be used: a menu, a canvas, an entry of “+ New”. */
export const goTo = (path: string, { replace = false } = {}): void =>
  void router().navigate(path, { replace });

export type OpenConceptOptions =
  /** In the side panel. What is behind it stays visible and as it is, also a drawing on the full screen. */
  | { show?: 'beside'; blockId?: Id | undefined }
  /** As a page that fills the window, with this drawing of it on the full screen, and there with what has these words. */
  | {
      show: 'full';
      blockId?: Id | undefined;
      drawingId?: Id | undefined;
      find?: string | undefined;
    };

/**
 * Opens the page of a concept, from everywhere in the app. Going back in the browser always leads to where the user was before. It can be called right after the concept was
 * made, before anything is saved. A passage (`blockId`) is scrolled to, also when the same one is asked for twice. When the concept fills the window already, `beside` opens
 * no second one, and only goes to the passage.
 */
export function openConcept(id: Id, options: OpenConceptOptions = {}): void {
  const { blockId } = options;
  if (options.show !== 'full') {
    const { pathname, drawing, peek } = router();
    const isPage = pathname === routes.concept(id) && !drawing.drawingId;
    if (blockId || !isPage) peek({ type: 'concept', id, blockId });
    return;
  }
  const { drawingId, find } = options;
  if (blockId || find) askAgain('page');
  goTo(routes.concept(id, blockId, { drawingId, find }));
}

/** Opens a drawing on the full screen. `pageOf` is the concept on whose page it is. */
export const showDrawing = (id: Id, pageOf: Id | null): void => router().drawing.open(id, pageOf);

/** Closes it, and leads back to where it was opened. */
export const leaveDrawing = (): void => router().drawing.close();
