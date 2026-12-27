import { useEffect, useState, type ReactNode } from 'react';
import { NavigationType, useBlocker } from 'react-router';
import { reserveDrawing, retryDrawing, useDrawing } from '@/data';
import type { Id } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DrawingCanvas } from './DrawingCanvas';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, useOpenDrawing } from './drawing-session';
import type { DrawingEngine } from './engine';
import { loadEngine } from './engines';
import { updatePicture } from './picture';

/**
 * Shows the open drawing on top of everything. There is one for the whole app, because an editor
 * may replace its blocks at any time, which must not close the canvas. `notice` is what the app
 * has to say while it is covered.
 */
export function DrawingHost({ notice }: { notice: ReactNode }) {
  const id = useOpenDrawing((state) => state.id);
  return id && <FullScreen key={id} id={id} notice={notice} />;
}

type Session =
  | { status: 'opening' }
  | { status: 'taken' }
  | { status: 'error'; message: string }
  | { status: 'ready'; engine: DrawingEngine };

/** Another tab may only be making the picture, which takes a moment. */
const PATIENCE = 2_000;

async function reserve(id: Id): Promise<(() => void) | null> {
  const until = performance.now() + PATIENCE;
  for (;;) {
    const release = await reserveDrawing(id);
    if (release || performance.now() > until) return release;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Reserves the drawing for this tab. Afterwards its picture is updated and it is given back. */
function useSession(id: Id, format: string | null): Session {
  const [session, setSession] = useState<Session>({ status: 'opening' });
  useEffect(() => {
    if (!format) return;
    let isOpen = true;
    let release: (() => void) | null = null;
    const open = async (): Promise<Session> => {
      const engine = await loadEngine(format);
      release = await reserve(id);
      return release ? { status: 'ready', engine } : { status: 'taken' };
    };
    const finish = async () => {
      if (!release) return;
      // The canvas is removed right after this, and still has to save what was drawn last.
      await Promise.resolve();
      try {
        await updatePicture(id);
      } catch (error) {
        // The drawing itself is saved. Another attempt is made when it is shown.
        console.warn(error);
      }
      release();
    };
    open()
      .catch((error: unknown): Session => ({ status: 'error', message: reasonOf(error) }))
      .then((next) => (isOpen ? setSession(next) : finish()))
      .catch(console.error);
    return () => {
      isOpen = false;
      void finish();
    };
  }, [id, format]);
  return session;
}

/** Going back in the browser means the canvas, because it hides the page that would change. */
function useCloseWithBack(): void {
  const { state, reset } = useBlocker(({ historyAction }) => historyAction === NavigationType.Pop);
  useEffect(() => {
    if (state !== 'blocked') return;
    reset();
    closeDrawing();
  }, [state, reset]);
}

function FullScreen({ id, notice }: { id: Id; notice: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  useCloseWithBack();
  // While rendering, because the canvas and its buttons take the focus as soon as they appear.
  const [restoreCursor] = useState(() => rememberCursor(id));
  useEffect(() => restoreCursor, [restoreCursor]);

  return (
    <div
      role="dialog"
      aria-modal
      aria-label="Drawing"
      data-overlay="full"
      className="fixed inset-0 z-30 flex flex-col bg-bg"
    >
      {notice}
      <ErrorBoundary onClose={closeDrawing}>
        <OpenDrawing
          key={attempt}
          id={id}
          onRetry={() => {
            retryDrawing(id);
            setAttempt(attempt + 1);
          }}
        />
      </ErrorBoundary>
    </div>
  );
}

/**
 * Returns a function that brings back the focus and the text cursor. Drawing removes the cursor,
 * and text editors do not notice that, so nothing could be typed afterwards. The focus goes to the
 * picture when what had it is gone, because the editor may have been loading or replace its blocks.
 */
function rememberCursor(id: Id): () => void {
  const element = document.activeElement;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  return () => {
    // The page behind cannot take the focus until the canvas is gone.
    setTimeout(() => {
      const target = element?.isConnected
        ? element
        : document.querySelector(`[data-picture-of="${id}"]`);
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
      if (range && selection?.rangeCount === 0) selection.addRange(range);
    });
  };
}

function OpenDrawing({ id, onRetry }: { id: Id; onRetry: () => void }) {
  const entry = useDrawing(id);
  const session = useSession(id, entry.status === 'ready' ? entry.value.content.format : null);
  const isClosing = useOpenDrawing((state) => state.isClosing);
  const done = (
    // The canvas takes the focus itself. Everywhere else, Enter and Esc close.
    <Button variant="primary" autoFocus disabled={isClosing} onClick={closeDrawing}>
      {isClosing ? 'Adding the image…' : 'Done'}
    </Button>
  );
  const problem = (title: string, description?: string) => (
    <EmptyState
      className="flex-1"
      title={title}
      description={description}
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
  const content = (): ReactNode => {
    if (entry.status === 'missing') return problem('This drawing is no longer stored');
    if (entry.status === 'error') return problem('The drawing could not be opened', entry.message);
    if (session.status === 'error') {
      return problem('The drawing could not be opened', session.message);
    }
    if (session.status === 'taken') {
      return problem(
        'This drawing is open in another tab',
        'Close it there first, so that the two tabs do not overwrite each other.',
      );
    }
    return <Loading className="flex-1" label="Opening drawing…" />;
  };

  if (session.status === 'ready' && entry.status === 'ready') {
    return <DrawingCanvas drawing={entry.value} engine={session.engine} actions={done} />;
  }
  return (
    <div
      role="presentation"
      className="flex flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeDrawing();
      }}
    >
      <DrawingHeader>{done}</DrawingHeader>
      {content()}
    </div>
  );
}
