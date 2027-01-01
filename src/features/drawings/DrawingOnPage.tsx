import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { hasCurrentPreview, readAttachment, retryDrawing, useDrawing } from '@/data';
import { MAX_RECORD_BYTES } from '@/contract';
import { MINDMAP_FORMAT, type Drawing, type DrawingContent, type Id } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { whenIdle } from '@/shared/lib/when-idle';
import { useResolvedTheme } from '@/shared/preferences';
import { isEditable, keyOf } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { toast } from '@/shared/ui/toast';
import { isNaming, noteDrawingOnPage } from './drawing-session';
import type {
  DrawingEditorProps,
  DrawingHandle,
  DrawnSelection,
  MapSupport,
  OnPageProps,
  SelectedShapes,
} from './engine';
import { loadEngine } from './engines';
import { OtherVersion } from './OtherVersion';
import { updatePicture } from './picture';
import { giveBack, reserve } from './reserve';
import { useSavedDrawing } from './use-saved-drawing';
import { StayWhile, useImages } from './waiting-for-images';

/** Whether the user draws, or only looks. */
export interface DrawingMode {
  isEditing: boolean;
  /** It takes a moment, because only one tab can draw. */
  isChanging: boolean;
  setEditing: (isEditing: boolean) => void;
}

interface DrawingOnPageProps extends Pick<
  OnPageProps,
  'view' | 'onView' | 'nameOfLink' | 'focusId' | 'arriving' | 'onArrived' | 'onPasteLinks'
> {
  id: Id;
  onLink: DrawingEditorProps['onLink'];
  /** Whether the page wants to draw, where that is not chosen for each drawing. */
  wantsEditing?: boolean;
  /** After something was drawn and saved. */
  onDrawn: () => void;
  /** Ctrl+K while something is selected. */
  onLinkKey: (selection: DrawnSelection) => void;
  handle: Ref<DrawingHandle>;
  /** For a mindmap, whose branches lead to concepts and are connected like them. */
  mapSupport?: MapSupport;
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
  // Before anything is loaded: whoever is in another text later has gone there meanwhile.
  const [cameFrom] = useState(() => document.activeElement);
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
          <Canvas {...props} drawing={entry.value} cameFrom={cameFrom} />
        </ErrorBoundary>
      );
  }
}

/** There is time left to go on somewhere else before nothing can be saved any more. */
const NEARLY_FULL = MAX_RECORD_BYTES * 0.8;
/** After a change by an AI, whose drawings have no picture yet. */
const PICTURE_DELAY = 1_500;
/** A mindmap is open for writing all the time, and nobody waits for its picture: only backups have it. */
const PICTURE_DELAY_OF_MAP = 30_000;

function Canvas({
  id,
  drawing,
  view,
  onView,
  nameOfLink,
  focusId,
  arriving,
  onArrived,
  onPasteLinks,
  onLink,
  wantsEditing,
  onDrawn,
  onLinkKey,
  handle,
  mapSupport,
  renderHeader,
  renderSelection,
  cameFrom,
}: DrawingOnPageProps & { drawing: Drawing; cameFrom: Element | null }) {
  const theme = useResolvedTheme();
  const isMindmap = drawing.content.format === MINDMAP_FORMAT;
  const { value: engine, problem } = useLoaded(drawing.content.format, () =>
    loadEngine(drawing.content.format),
  );
  if (problem) throw new Error(problem);
  const { shown, onChange, onWriting, flush } = useSavedDrawing(drawing, onDrawn);
  const [selection, setSelection] = useState<DrawnSelection | null>(null);
  const canvas = useRef<DrawingHandle>(null);

  /** Nobody has asked for it when an empty drawing begins with it, or a mindmap, which is always ready to be written on. */
  const [wanted, setWanted] = useState<'asked' | 'unasked' | null>(
    arriving || wantsEditing
      ? 'asked'
      : (isMindmap || drawing.content.scene === null) && wantsEditing === undefined
        ? 'unasked'
        : null,
  );
  const { isBusy, isHolding, letGo, noteBusy, waitForImages } = useImages();
  const isReserved = useReservation(id, wanted !== null, !isMindmap, () => {
    setWanted(null);
    if (wanted !== 'asked') return;
    toast({
      title: `This ${isMindmap ? 'mindmap' : 'drawing'} is being edited in another tab`,
      description:
        'Choose “View” or close it there first, so that the two do not overwrite each other.',
    });
  });
  const isEditing = wanted !== null && isReserved;
  useImperativeHandle(handle, () => ({
    setLink: (ids, link) => canvas.current?.setLink(ids, link),
    reveal: (elementId) => canvas.current?.reveal(elementId),
    take: (ids) => canvas.current?.take(ids) ?? null,
    focus: () => canvas.current?.focus(),
    undo: () => (isEditing && canvas.current?.undo()) || false,
    redo: () => (isEditing && canvas.current?.redo()) || false,
  }));
  const stop = () =>
    waitForImages(() => {
      flush();
      setSelection(null);
      setWanted(null);
    });
  const setEditing = (next: boolean) => (next ? setWanted('asked') : stop());

  const [followed, setFollowed] = useState(wantsEditing);
  if (followed !== wantsEditing) {
    setFollowed(wantsEditing);
    if (wantsEditing) setWanted('asked');
  }
  const stopWithPage = useEffectEvent(stop);
  useEffect(() => {
    if (wantsEditing === false) stopWithPage();
  }, [wantsEditing]);

  const isNearlyFull = useIsNearlyFull(drawing.content);

  /**
   * Who is writing goes on with that, such as the name of a new layer, or a note that was opened together with the diagram. Only the text in which he has asked
   * for a drawing gives the cursor away, as soon as one can draw.
   */
  const mayTakeFocus = () => {
    const at = document.activeElement;
    return !isEditable(at) || (isEditing && at === cameFrom && !isNaming());
  };
  const begin = useEffectEvent(() => {
    if (mayTakeFocus()) canvas.current?.focus();
  });
  // The keys are for the canvas now, and not for the button that was pressed.
  useEffect(() => {
    if (isEditing) begin();
  }, [isEditing]);

  const isOutdated =
    (isMindmap || !isEditing) && drawing.content.scene !== null && !hasCurrentPreview(drawing);
  const delay = isMindmap ? PICTURE_DELAY_OF_MAP : PICTURE_DELAY;
  useEffect(() => {
    if (!isOutdated) return;
    const timer = setTimeout(() => void updatePicture(id).catch(console.warn), delay);
    return () => clearTimeout(timer);
  }, [id, isOutdated, delay]);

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
                This {isMindmap ? 'mindmap' : 'drawing'} was also changed somewhere else.
              </span>
              <Button onClick={() => setEditing(true)}>Choose a version</Button>
            </>
          )}
        </div>
      )}
      {isEditing && isNearlyFull && (
        <p role="status" className="border-b border-line px-3 py-1.5 text-fg-muted">
          This {isMindmap ? 'mindmap' : 'drawing'} is almost as large as one can be. Go on with a
          new board soon.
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
          drawingId={id}
          content={shown}
          theme={theme}
          readFile={readAttachment}
          onChange={onChange}
          onBusy={noteBusy}
          onWriting={(isWriting) => {
            onWriting(isWriting);
            // Whoever only has a mindmap open is not busy with it.
            if (isMindmap) noteDrawingOnPage(isWriting ? id : null);
          }}
          onClose={() => {}}
          onLink={onLink}
          mapSupport={mapSupport}
          onPage={{
            isReadOnly: !isEditing,
            view,
            onView,
            onSelect: setSelection,
            nameOfLink,
            focusId,
            arriving,
            onArrived,
            onPasteLinks,
            handle: canvas,
            mayTakeFocus,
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

/**
 * Reserves the drawing for as long as it is wanted, and gives it back with a new picture. `isDrawing` says that the user is busy with it all that time.
 */
function useReservation(
  id: Id,
  isWanted: boolean,
  isDrawing: boolean,
  onTaken: () => void,
): boolean {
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
      if (isDrawing) noteDrawingOnPage(id);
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
  }, [id, isWanted, isDrawing]);
  return isReserved;
}

export type { DrawingHandle, DrawnSelection, SelectedShapes };
