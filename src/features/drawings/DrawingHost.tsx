import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { NavigationType, useBlocker } from 'react-router';
import { retryDrawing, useDrawing } from '@/data';
import { MINDMAP_FORMAT, type Id } from '@/domain';
import { usePeek } from '@/navigation';
import { IS_NEW } from '@/shared/config/space';
import { reasonOf } from '@/shared/lib/format';
import { InFrontContext, isEditable } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DrawingCanvas } from './DrawingCanvas';
import { DrawingHeader } from './DrawingHeader';
import { closeDrawing, useOpenDrawing } from './drawing-session';
import type { DrawingEngine, MapSupport } from './engine';
import { loadEngine } from './engines';
import { createNodeSupport } from './nodes/map-support';
import { giveBack, reserve } from './reserve';
import { useAddressedDrawing } from './use-addressed-drawing';

/**
 * Shows the open drawing on top of everything. There is one for the whole app, because an editor
 * may replace its blocks at any time, which must not close the canvas. `notice` is what the app
 * has to say while it is covered.
 */
export function DrawingHost(props: HostProps) {
  const id = useOpenDrawing((state) => state.id);
  return (
    <>
      {IS_NEW && <FollowAddress />}
      {id &&
        (IS_NEW ? (
          <InFront key={id} id={id} {...props} />
        ) : (
          <FullScreen key={id} id={id} {...props} />
        ))}
    </>
  );
}

function FollowAddress() {
  useAddressedDrawing();
  return null;
}

interface HostProps {
  notice: ReactNode;
  /** What stays usable beside the drawing, such as the page of a concept that a node leads to. */
  beside?: ReactNode;
  /** What a mindmap needs of other features. Only loaded for one. */
  loadMapSupport: () => Promise<MapSupport>;
}

type Session =
  | { status: 'opening' }
  | { status: 'taken' }
  | { status: 'error'; message: string }
  | { status: 'ready'; engine: DrawingEngine; mapSupport: MapSupport | undefined };

/** Reserves the drawing for this tab. Afterwards its picture is updated and it is given back. */
function useSession(
  id: Id,
  format: string | null,
  loadMapSupport: HostProps['loadMapSupport'],
  pageOf: Id | null,
): Session {
  const [session, setSession] = useState<Session>({ status: 'opening' });
  const loadSupport = useEffectEvent(async () =>
    IS_NEW ? createNodeSupport(pageOf) : loadMapSupport(),
  );
  useEffect(() => {
    if (!format) return;
    let isOpen = true;
    let release: (() => void) | null = null;
    const open = async (): Promise<Session> => {
      const engine = await loadEngine(format);
      const mapSupport = format === MINDMAP_FORMAT ? await loadSupport() : undefined;
      release = await reserve(id);
      return release ? { status: 'ready', engine, mapSupport } : { status: 'taken' };
    };
    const finish = async () => {
      if (release) await giveBack(id, release);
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
export function useCloseWithBack(close: () => void): void {
  const closeNow = useEffectEvent(close);
  const { state, reset } = useBlocker(({ historyAction }) => historyAction === NavigationType.Pop);
  useEffect(() => {
    if (state !== 'blocked') return;
    reset();
    closeNow();
  }, [state, reset]);
}

function FullScreen({ id, notice, loadMapSupport }: HostProps & { id: Id }) {
  const [attempt, setAttempt] = useState(0);
  useCloseWithBack(closeDrawing);
  // While rendering, because the canvas and its buttons take the focus as soon as they appear.
  const [restoreCursor] = useState(() => rememberCursor(id));
  useEffect(() => restoreCursor, [restoreCursor]);

  return (
    <div
      role="dialog"
      aria-modal
      aria-label="Drawing"
      data-overlay="full"
      className="fixed inset-0 z-30 flex bg-bg"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        {notice}
        <ErrorBoundary onClose={closeDrawing}>
          <OpenDrawing
            key={attempt}
            id={id}
            loadMapSupport={loadMapSupport}
            onRetry={() => {
              retryDrawing(id);
              setAttempt(attempt + 1);
            }}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
}

/** What takes the keys of a drawing. */
const CANVAS = '[role="application"], .excalidraw-container';

/** In Tech and Life: the page of a concept can be open beside it, and everything there works as it does beside a page. */
function InFront({ id, notice, beside, loadMapSupport }: HostProps & { id: Id }) {
  const [attempt, setAttempt] = useState(0);
  const peek = usePeek();
  const [restoreCursor] = useState(() => rememberCursor(id));
  useEffect(() => restoreCursor, [restoreCursor]);
  const frame = useRef<HTMLDivElement>(null);

  // What had the focus can disappear, like a note or the bar of something that was taken away. The keys are for the canvas then.
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      const canvas = frame.current?.querySelector<HTMLElement>(CANVAS);
      if (event.target !== document.body || !canvas) return;
      canvas.focus({ preventScroll: true });
      event.stopImmediatePropagation();
      if (!canvas.dispatchEvent(new KeyboardEvent('keydown', event))) event.preventDefault();
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, []);

  /** Escape closes what is open beside it first. Who is writing, and a menu, a note or a picker in front of it, get it before. */
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const isOverlay = (event.target as Element).closest('[data-overlay]') !== null;
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    if (!peek.target || isOverlay || isEditable(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    peek.close();
    event.currentTarget.querySelector<HTMLElement>(CANVAS)?.focus({ preventScroll: true });
  };
  return (
    <InFrontContext value={true}>
      <div
        ref={frame}
        role="dialog"
        aria-modal
        aria-label="Drawing"
        data-in-front
        className="fixed inset-0 z-30 flex bg-bg"
        onKeyDownCapture={onKeyDownCapture}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          {notice}
          <ErrorBoundary onClose={closeDrawing}>
            <OpenDrawing
              key={attempt}
              id={id}
              loadMapSupport={loadMapSupport}
              onRetry={() => {
                retryDrawing(id);
                setAttempt(attempt + 1);
              }}
            />
          </ErrorBoundary>
        </div>
        {beside}
      </div>
    </InFrontContext>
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

function OpenDrawing({
  id,
  loadMapSupport,
  onRetry,
}: Pick<HostProps, 'loadMapSupport'> & { id: Id; onRetry: () => void }) {
  const entry = useDrawing(id);
  const format = entry.status === 'ready' ? entry.value.content.format : undefined;
  const pageOf = useOpenDrawing((state) => state.pageOf);
  const session = useSession(id, format ?? null, loadMapSupport, pageOf);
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
    const { engine, mapSupport } = session;
    return (
      <DrawingCanvas
        drawing={entry.value}
        pageOf={pageOf}
        engine={engine}
        actions={done}
        mapSupport={mapSupport}
      />
    );
  }
  return (
    <div
      role="presentation"
      className="flex flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === 'Escape') closeDrawing();
      }}
    >
      <DrawingHeader {...(format && { format })}>{done}</DrawingHeader>
      {content()}
    </div>
  );
}
