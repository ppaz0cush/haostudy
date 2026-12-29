import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { useBlocker } from 'react-router';
import { hasCurrentPreview, readAttachment, retryDrawing, useDrawing } from '@/data';
import { MAX_RECORD_BYTES } from '@/contract';
import type { Drawing, DrawingContent, Id } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { finishBeforeLeaving } from '@/shared/lib/unfinished';
import { whenIdle } from '@/shared/lib/when-idle';
import { useResolvedTheme } from '@/shared/preferences';
import { keyOf } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { toast } from '@/shared/ui/toast';
import { noteDrawingOnPage } from './drawing-session';
import type {
  DrawingEditorProps,
  DrawingHandle,
  DrawnSelection,
  OnPageProps,
  SelectedShapes,
} from './engine';
import { loadEngine } from './engines';
import { OtherVersion } from './OtherVersion';
import { updatePicture } from './picture';
import { giveBack, reserve } from './reserve';
import { useSavedDrawing } from './use-saved-drawing';

/** Whether the user draws, or only looks. */
export interface DrawingMode {
  isEditing: boolean;
  /** It takes a moment, because only one tab can draw. */
  isChanging: boolean;
  setEditing: (isEditing: boolean) => void;
}

interface DrawingOnPageProps extends Pick<
  OnPageProps,
  'view' | 'onView' | 'nameOfLink' | 'focusId'
> {
  id: Id;
  onLink: DrawingEditorProps['onLink'];
  /** After something was drawn and saved. */
  onDrawn: () => void;
  /** Ctrl+K while something is selected. */
  onLinkKey: (selection: DrawnSelection) => void;
  handle: Ref<DrawingHandle>;
  /** Above the canvas. Without a mode, nothing can be drawn at the moment. */
  renderHeader: (mode: DrawingMode | null) => ReactNode;
  /** Lies on top of the canvas. */
  renderSelection: (selection: DrawnSelection) => ReactNode;
}

/**
 * A drawing that is a page of its own. Several tabs can look at it, and one of them can draw. Everything that belongs to
 * the page itself comes from outside.
 */
export function DrawingOnPage(props: DrawingOnPageProps) {
  const { id, renderHeader } = props;
  const entry = useDrawing(id);
  const instead = (content: ReactNode) => (
    <div className="flex min-h-0 flex-1 flex-col">
      {renderHeader(null)}
      {content}
    </div>
  );
  switch (entry.status) {
    case 'loading':
      return instead(<Loading className="flex-1" />);
    case 'missing':
      return instead(
        <EmptyState className="flex-1" title="What was drawn here is no longer stored" />,
      );
    case 'error':
      return instead(
        <EmptyState
          className="flex-1"
          title="The drawing could not be loaded"
          description={entry.message}
          action={<Button onClick={() => retryDrawing(id)}>Try again</Button>}
        />,
      );
    default:
      return (
        <ErrorBoundary
          renderInstead={(reason) =>
            instead(
              <EmptyState
                className="flex-1"
                title="The drawing could not be shown"
                description={reason}
              />,
            )
          }
        >
          <Canvas {...props} drawing={entry.value} />
        </ErrorBoundary>
      );
  }
}

/** Nobody has to stay because of an image that never arrives. */
const LONGEST_WAIT = 10_000;
/** There is time left to go on somewhere else before nothing can be saved any more. */
const NEARLY_FULL = MAX_RECORD_BYTES * 0.8;
/** After a change by an AI, whose drawings have no picture yet. */
const PICTURE_DELAY = 1_500;

function Canvas({
  id,
  drawing,
  view,
  onView,
  nameOfLink,
  focusId,
  onLink,
  onDrawn,
  onLinkKey,
  handle,
  renderHeader,
  renderSelection,
}: DrawingOnPageProps & { drawing: Drawing }) {
  const theme = useResolvedTheme();
  const { value: engine, problem } = useLoaded(drawing.content.format, () =>
    loadEngine(drawing.content.format),
  );
  if (problem) throw new Error(problem);
  const { shown, onChange, onWriting, flush } = useSavedDrawing(drawing, onDrawn);
  const [selection, setSelection] = useState<DrawnSelection | null>(null);
  const canvas = useRef<DrawingHandle>(null);
  useImperativeHandle(handle, () => ({
    setLink: (ids, link) => canvas.current?.setLink(ids, link),
    reveal: (elementId) => canvas.current?.reveal(elementId),
    focus: () => canvas.current?.focus(),
  }));

  /** Nobody has asked for it when an empty drawing begins with it. */
  const [wanted, setWanted] = useState<'asked' | 'empty' | null>(
    drawing.content.scene === null ? 'empty' : null,
  );
  const { isBusy, isHolding, letGo, noteBusy, waitForImages } = useImages();
  const isReserved = useReservation(id, wanted !== null, () => {
    setWanted(null);
    if (wanted !== 'asked') return;
    toast({
      title: 'This drawing is being edited in another tab',
      description:
        'Choose “View” or close it there first, so that the two do not overwrite each other.',
    });
  });
  const isEditing = wanted !== null && isReserved;
  const setEditing = (next: boolean) => {
    if (next) return setWanted('asked');
    waitForImages(() => {
      flush();
      setSelection(null);
      setWanted(null);
    });
  };

  const isNearlyFull = useIsNearlyFull(drawing.content);

  // The keys are for the canvas now, and not for the button that was pressed.
  useEffect(() => {
    if (isEditing) canvas.current?.focus();
  }, [isEditing]);

  const isOutdated = !isEditing && drawing.content.scene !== null && !hasCurrentPreview(drawing);
  useEffect(() => {
    if (!isOutdated) return;
    const timer = setTimeout(() => void updatePicture(id).catch(console.warn), PICTURE_DELAY);
    return () => clearTimeout(timer);
  }, [id, isOutdated]);

  if (!engine) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {renderHeader(null)}
        <Loading className="flex-1" />
      </div>
    );
  }
  const { Editor } = engine;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {renderHeader({ isEditing, isChanging: wanted !== null && !isEditing, setEditing })}
      {drawing.conflicts.length > 0 && (
        <div className="flex items-center justify-end gap-2 border-b border-line px-3 py-1.5">
          {isEditing ? (
            <OtherVersion drawing={drawing} flush={flush} />
          ) : (
            <>
              <span role="status" className="text-fg-muted">
                This drawing was also changed somewhere else.
              </span>
              <Button onClick={() => setEditing(true)}>Choose a version</Button>
            </>
          )}
        </div>
      )}
      {isEditing && isNearlyFull && (
        <p role="status" className="border-b border-line px-3 py-1.5 text-fg-muted">
          This drawing is almost as large as one can be. Go on with a new board soon.
        </p>
      )}
      <div
        className="relative min-h-0 flex-1"
        onKeyDownCapture={(event) => {
          if (!isEditing || keyOf(event.nativeEvent) !== 'mod+k') return;
          // The canvas would ask for an address, also when nothing is selected that could have one.
          event.preventDefault();
          event.stopPropagation();
          if (selection) onLinkKey(selection);
          else passOn(event.nativeEvent, event.currentTarget);
        }}
      >
        <Editor
          content={shown}
          theme={theme}
          readFile={readAttachment}
          onChange={onChange}
          onBusy={noteBusy}
          onWriting={onWriting}
          onClose={() => {}}
          onLink={onLink}
          onPage={{
            isReadOnly: !isEditing,
            view,
            onView,
            onSelect: setSelection,
            nameOfLink,
            focusId,
            handle: canvas,
          }}
        />
        {isEditing && selection && renderSelection(selection)}
      </div>
      {isHolding && <StayWhile isBusy={isBusy} onDone={letGo} />}
    </div>
  );
}

/** Counting takes several frames for a large drawing, so it waits until the browser has nothing else to do. */
function useIsNearlyFull(content: DrawingContent): boolean {
  const [isNearlyFull, setNearlyFull] = useState(false);
  useEffect(
    () => whenIdle(() => setNearlyFull(new Blob([JSON.stringify(content)]).size > NEARLY_FULL)),
    [content],
  );
  return isNearlyFull;
}

/** Gives a key that the canvas must not get to the rest of the app. */
const passOn = ({ key, code, ctrlKey, metaKey }: KeyboardEvent, area: Element) =>
  area.parentElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, code, ctrlKey, metaKey, bubbles: true, cancelable: true }),
  );

/** Reserves the drawing for as long as it is wanted, and gives it back with a new picture. */
function useReservation(id: Id, isWanted: boolean, onTaken: () => void): boolean {
  const [isReserved, setReserved] = useState(false);
  const refuse = useEffectEvent(onTaken);
  useEffect(() => {
    if (!isWanted) return;
    let isOpen = true;
    let release: (() => void) | null = null;
    const open = async () => {
      const found = await reserve(id);
      if (!isOpen) return found?.();
      if (!found) return refuse();
      release = found;
      noteDrawingOnPage(id);
      setReserved(true);
    };
    open().catch((error: unknown) => {
      console.warn(error);
      if (isOpen) refuse();
    });
    return () => {
      isOpen = false;
      setReserved(false);
      noteDrawingOnPage(null);
      if (release) void giveBack(id, release);
    };
  }, [id, isWanted]);
  return isReserved;
}

/** A pasted image is a part of the drawing only a moment later, and would be lost by leaving before. */
function useImages() {
  const [isBusy, setBusy] = useState(false);
  const [isHolding, setHolding] = useState(false);
  const waiting = useRef<(() => void) | null>(null);
  const settle = () => {
    setBusy(false);
    waiting.current?.();
    waiting.current = null;
  };
  const giveUp = useEffectEvent(settle);
  useEffect(() => {
    if (!isBusy) return;
    const { promise, resolve } = Promise.withResolvers<void>();
    finishBeforeLeaving(promise);
    const timer = setTimeout(giveUp, LONGEST_WAIT);
    return () => {
      clearTimeout(timer);
      resolve();
    };
  }, [isBusy]);
  return {
    isBusy,
    isHolding,
    letGo: () => setHolding(false),
    noteBusy: (next: boolean) => {
      if (next) {
        setBusy(true);
        setHolding(true);
      } else if (isBusy) settle();
    },
    waitForImages: (then: () => void) => {
      if (isBusy) waiting.current = then;
      else then();
    },
  };
}

/** Whoever leaves the page meanwhile leaves it as soon as that is possible without losing anything. */
function StayWhile({ isBusy, onDone }: { isBusy: boolean; onDone: () => void }) {
  const blocker = useBlocker(isBusy);
  const { state } = blocker;
  const goOn = useEffectEvent(() => {
    if (blocker.state === 'blocked') blocker.proceed();
    else if (blocker.state === 'unblocked') onDone();
  });
  useEffect(() => {
    if (!isBusy && state !== 'proceeding') goOn();
  }, [isBusy, state]);
  return null;
}

export type { DrawingHandle, DrawnSelection, SelectedShapes };
