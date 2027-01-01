import { PenTool } from 'lucide-react';
import { use, useEffect, useState, type ReactNode } from 'react';
import { hasCurrentPreview, retryDrawing, transact, useDrawing } from '@/data';
import {
  arrowsIn,
  changeNote,
  nodesIn,
  type Drawing,
  type DrawingPreview,
  type Id,
} from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Loading } from '@/shared/ui/feedback';
import { openDrawing, useOpenDrawing } from './drawing-session';
import type { DrawingKind, LivePictureProps } from './engine';
import { kindOf } from './engines';
import { showLineNote } from './nodes/lines';
import { showNoteOn } from './nodes/note';
import { Signs } from './nodes/Signs';
import { pictureUrl, updatePicture, type ShownPicture } from './picture';
import { StepInTextContext } from './step-in-text';
import { loadFont } from './text-lines';
import { Unavailable } from './Unavailable';

interface DrawingViewProps {
  id: Id;
  caption: string;
  /** Unset for the natural size of the drawing. */
  width?: number | undefined;
  /** The concept on whose page it is. */
  pageOf?: Id | null | undefined;
  /** Instead of opening the canvas on top of the page. */
  onOpen?: () => void;
  /** Where it can only be looked at, its notes as well. */
  isReadOnly?: boolean;
}

/** The picture of a drawing. Clicking it opens the canvas, and its signs can be used at once. */
export function DrawingView(props: DrawingViewProps) {
  const { id } = props;
  const entry = useDrawing(id);
  switch (entry.status) {
    case 'loading':
      return <div className="h-40 rounded-md bg-hover" />;
    case 'missing':
      return <Unavailable message="This drawing is no longer stored" />;
    case 'error':
      return (
        <Unavailable message={`The drawing could not be loaded: ${entry.message}`}>
          <Button size="sm" onClick={() => retryDrawing(id)}>
            Try again
          </Button>
        </Unavailable>
      );
    default: {
      const kind = kindOf(entry.value.content.format);
      return (
        <ErrorBoundary
          renderInstead={(reason) => (
            <Unavailable message={`This drawing could not be shown. ${reason}`} />
          )}
        >
          {kind?.Picture ? (
            <LivePicture {...props} drawing={entry.value} kind={kind} Picture={kind.Picture} />
          ) : (
            <StoredPicture {...props} drawing={entry.value} kind={kind} />
          )}
          {entry.value.conflicts.length > 0 && (
            <p role="status" className="mt-2 text-xs text-fg-muted">
              The same thing was changed in two places. Open the drawing to see the other version.
            </p>
          )}
        </ErrorBoundary>
      );
    }
  }
}

/** The connection may have been lost, or another tab that was making the picture was closed. */
const TRY_AGAIN = 5_000;

/**
 * The picture of the drawing as it is now. An old one is never shown, not even for a moment, because after a change
 * by an AI it would be wrong. `last` is only good for its size.
 */
function usePicture(drawing: Drawing, isKnownKind: boolean) {
  const { id, content } = drawing;
  const theme = useResolvedTheme();
  const isBeingEdited = useOpenDrawing((state) => state.id === id);
  // Only a version of the app that has this kind of drawing can tell whether its picture is current.
  const isUsable = hasCurrentPreview(drawing) || !isKnownKind;
  const preview = isUsable ? drawing.preview : null;
  const [last, setLast] = useState<
    (DrawingPreview & ShownPicture & { theme: 'light' | 'dark' }) | null
  >(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isCurrent = last?.attachmentId === preview?.attachmentId;
  const picture = isCurrent ? last : null;
  const canBeMade = isKnownKind || preview !== null;
  const isDone = content.scene === null || isBeingEdited || picture?.theme === theme || !canBeMade;

  useEffect(() => {
    if (isDone) return;
    let isWanted = true;
    const show = async () => {
      if (!preview) return updatePicture(id);
      const shown = await pictureUrl(preview, theme).catch(() => null);
      if (shown === null) return updatePicture(id, { isLost: true });
      if (isWanted) setLast({ ...preview, ...shown, theme });
    };
    const attempt = () => {
      show().then(
        () => isWanted && setProblem(null),
        (error: unknown) => isWanted && setProblem(reasonOf(error)),
      );
    };
    attempt();
    const timer = setInterval(attempt, TRY_AGAIN);
    return () => {
      isWanted = false;
      clearInterval(timer);
    };
  }, [id, preview, theme, isDone]);

  return { picture, last, problem, isBeingMade: !preview, canBeMade };
}

interface PictureProps extends DrawingViewProps {
  drawing: Drawing;
  kind: DrawingKind | undefined;
}

const describe = ({ caption, drawing: { content } }: PictureProps): string =>
  caption || content.plainText.replaceAll('\n', ', ').slice(0, 200);

/** Shows and changes notes on a page, without opening the drawing. */
function useNotes({ id, drawing, isReadOnly }: PictureProps): LivePictureProps['onNote'] {
  const addStep = use(StepInTextContext);
  const { content } = drawing;
  return (drawnId, anchor, isWriting) => {
    const drawn = [...nodesIn(content), ...arrowsIn(content)].find((one) => one.id === drawnId);
    if (!drawn) {
      return showLineNote(drawnId, anchor, isWriting, {
        readOnly: isReadOnly ?? false,
        onChanged: addStep,
      });
    }
    showNoteOn(drawn.text, {
      anchor,
      value: drawn.note,
      // Nobody writes over what is being drawn at the moment.
      ...(isReadOnly || useOpenDrawing.getState().id === id
        ? { readOnly: true }
        : {
            isWriting,
            onChange: (note) => {
              transact({ label: 'Change note', mergeKey: `note ${id} ${drawnId}` }, (_, contents) =>
                contents.draw(id, (now) => changeNote(now, drawnId, note)),
              );
              addStep();
            },
          }),
    });
  };
}

/** The signs lie on the button, because one button cannot be in another. */
function OpenButton({
  label,
  className,
  children,
  onTop,
  width,
  ...props
}: PictureProps & {
  label: string;
  className?: string;
  width: number | undefined;
  children: ReactNode;
  onTop?: ReactNode;
}) {
  const { id, drawing, pageOf, onOpen } = props;
  const description = describe(props);
  const look = cn(
    'block max-w-full cursor-pointer rounded-md text-left outline-none hover:ring-1 hover:ring-line-strong focus-visible:ring-2 focus-visible:ring-accent',
    className,
  );
  const button = {
    type: 'button' as const,
    onClick: onOpen ?? (() => openDrawing(id, pageOf)),
    'data-picture-of': id,
    'aria-label': description ? `Open ${label}: ${description}` : `Open ${label}`,
  };
  if (drawing.content.scene === null) {
    return (
      <button {...button} className={look} style={{ width }}>
        {children}
      </button>
    );
  }
  return (
    <div className="relative w-fit max-w-full" style={{ width }}>
      <button {...button} className={cn(look, 'absolute inset-0 size-full')} />
      <div className="drawing-picture relative">
        {children}
        {onTop}
      </div>
    </div>
  );
}

function Empty({ kind }: { kind: DrawingKind | undefined }) {
  const Icon = kind?.icon ?? PenTool;
  const isMindmap = kind?.Picture !== undefined;
  const name = kind?.label.toLowerCase() ?? 'drawing';
  return (
    <span className="flex h-24 w-80 max-w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-fg-muted">
      <Icon size={16} aria-hidden /> Empty {name}. Click to {isMindmap ? 'begin' : 'draw'}.
    </span>
  );
}

function StoredPicture(props: PictureProps) {
  const { drawing, width, kind } = props;
  const { content, preview } = drawing;
  const { picture, last, problem, isBeingMade, canBeMade } = usePicture(
    drawing,
    kind !== undefined,
  );
  const isEmpty = content.scene === null;
  const size = isEmpty ? null : (preview ?? last);
  const onNote = useNotes(props);
  const origin = picture?.origin;
  return (
    <OpenButton
      {...props}
      label="drawing"
      width={size ? (width ?? size.width) : undefined}
      onTop={
        picture &&
        origin && (
          <svg
            viewBox={`${origin.x} ${origin.y} ${picture.width} ${picture.height}`}
            className="absolute inset-0 size-full overflow-visible"
          >
            {kind?.signsOn?.(content).map(({ id, ...signs }) => (
              <Signs
                key={id}
                {...signs}
                {...(onNote && {
                  onNote: (anchor, isWriting) => onNote(id, anchor, isWriting),
                })}
              />
            ))}
          </svg>
        )
      }
    >
      {isEmpty ? (
        <Empty kind={kind} />
      ) : picture ? (
        <img
          // The browser would show the old one until it has read the new one.
          key={picture.attachmentId}
          src={picture.url}
          alt={describe(props)}
          width={picture.width}
          height={picture.height}
          draggable={false}
          className="h-auto w-full"
        />
      ) : problem || !canBeMade ? (
        <Unavailable
          message={
            problem
              ? `The picture could not be shown. ${problem}`
              : 'This version of HaoStudy does not have this kind of drawing, and no picture of it'
          }
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center overflow-hidden rounded-md bg-hover',
            size ? 'w-full' : 'h-40 w-80 max-w-full',
          )}
          // The text below stays where it is.
          style={size ? { aspectRatio: `${size.width} / ${size.height}` } : undefined}
        >
          {isBeingMade && <Loading label="Making the picture…" />}
        </div>
      )}
    </OpenButton>
  );
}

/** Backups and programs get a picture that is stored, and nobody waits for that one here. */
const STORE_PICTURE_AFTER = 5_000;

/**
 * Drawn anew whenever it is shown, because it depends on more than what is stored with it: what its concepts are called
 * now, and how they are connected.
 */
function LivePicture({
  Picture,
  ...props
}: PictureProps & { Picture: NonNullable<DrawingKind['Picture']> }) {
  const { drawing, width, kind } = props;
  const { id, content } = drawing;
  const onNote = useNotes(props);
  const { value: hasFont } = useLoaded(null, () =>
    loadFont().then(
      () => true,
      () => true,
    ),
  );
  const isBeingEdited = useOpenDrawing((state) => state.id === id);
  const isEmpty = content.scene === null;
  const isOutdated = !isEmpty && !isBeingEdited && !hasCurrentPreview(drawing);
  useEffect(() => {
    if (!isOutdated) return;
    const timer = setTimeout(() => void updatePicture(id).catch(console.warn), STORE_PICTURE_AFTER);
    return () => clearTimeout(timer);
  }, [id, isOutdated]);
  return (
    <OpenButton
      {...props}
      label={kind?.label.toLowerCase() ?? 'drawing'}
      className="mindmap-picture"
      width={isEmpty ? undefined : width}
    >
      {isEmpty ? (
        <Empty kind={kind} />
      ) : hasFont ? (
        <Picture content={content} onNote={onNote} />
      ) : (
        <div className="h-40 w-80 max-w-full rounded-md bg-hover" />
      )}
    </OpenButton>
  );
}
