import { Network, PenTool } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hasCurrentPreview, retryDrawing, useDrawing } from '@/data';
import { MINDMAP_FORMAT, type Drawing, type DrawingPreview, type Id } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Loading } from '@/shared/ui/feedback';
import { openDrawing, useOpenDrawing } from './drawing-session';
import { canDraw } from './engines';
import { PAGE_COLORS } from './mindmap/colors';
import { loadFont, useKnowledge } from './mindmap/knowledge';
import { MapPicture } from './mindmap/MapPicture';
import { pictureUrl, updatePicture } from './picture';
import { Unavailable } from './Unavailable';

interface DrawingViewProps {
  id: Id;
  caption: string;
  /** Unset for the natural size of the drawing. */
  width?: number | undefined;
  /** Instead of opening the canvas on top of the page. */
  onOpen?: () => void;
}

/** The picture of a drawing. Clicking it opens the canvas. */
export function DrawingView({ id, caption, width, onOpen }: DrawingViewProps) {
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
    default:
      return (
        <ErrorBoundary
          renderInstead={(reason) => (
            <Unavailable message={`This drawing could not be shown. ${reason}`} />
          )}
        >
          {entry.value.content.format === MINDMAP_FORMAT ? (
            <MindmapView drawing={entry.value} caption={caption} width={width} onOpen={onOpen} />
          ) : (
            <Picture drawing={entry.value} caption={caption} width={width} onOpen={onOpen} />
          )}
        </ErrorBoundary>
      );
  }
}

/** The connection may have been lost, or another tab that was making the picture was closed. */
const TRY_AGAIN = 5_000;

/**
 * The picture of the drawing as it is now. An old one is never shown, not even for a moment, because after a change
 * by an AI it would be wrong. `last` is only good for its size.
 */
function usePicture(drawing: Drawing) {
  const { id, content } = drawing;
  const theme = useResolvedTheme();
  const isBeingEdited = useOpenDrawing((state) => state.id === id);
  // Only a later version of the app can tell whether the picture of its own kind of drawing is current.
  const isUsable = hasCurrentPreview(drawing) || !canDraw(content.format);
  const preview = isUsable ? drawing.preview : null;
  const [last, setLast] = useState<
    (DrawingPreview & { url: string; theme: 'light' | 'dark' }) | null
  >(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isCurrent = last?.attachmentId === preview?.attachmentId;
  const picture = isCurrent ? last : null;
  const isDone = content.scene === null || isBeingEdited || picture?.theme === theme;

  useEffect(() => {
    if (isDone) return;
    let isWanted = true;
    const show = async () => {
      if (!preview) return updatePicture(id);
      const url = await pictureUrl(preview, theme).catch(() => null);
      if (url === null) return updatePicture(id, { isLost: true });
      if (isWanted) setLast({ ...preview, url, theme });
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

  return { picture, last, problem, isBeingMade: !preview };
}

function Picture({
  drawing,
  caption,
  width,
  onOpen,
}: Omit<DrawingViewProps, 'id'> & { drawing: Drawing }) {
  const { id, content, preview } = drawing;
  const { picture, last, problem, isBeingMade } = usePicture(drawing);
  const isEmpty = content.scene === null;
  const description = caption || content.plainText.replaceAll('\n', ', ').slice(0, 200);
  const size = isEmpty ? null : (preview ?? last);
  return (
    <button
      type="button"
      onClick={onOpen ?? (() => openDrawing(id))}
      data-picture-of={id}
      aria-label={description ? `Open drawing: ${description}` : 'Open drawing'}
      className="block max-w-full cursor-pointer rounded-md text-left outline-none hover:ring-1 hover:ring-line-strong focus-visible:ring-2 focus-visible:ring-accent"
      style={{ width: size ? (width ?? size.width) : undefined }}
    >
      {isEmpty ? (
        <span className="flex h-24 w-80 max-w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-fg-muted">
          <PenTool size={16} aria-hidden /> Empty drawing. Click to draw.
        </span>
      ) : picture ? (
        <img
          // The browser would show the old one until it has read the new one.
          key={picture.attachmentId}
          src={picture.url}
          alt={description}
          width={picture.width}
          height={picture.height}
          draggable={false}
          className="h-auto w-full"
        />
      ) : problem ? (
        <Unavailable message={`The picture could not be shown. ${problem}`} />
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
    </button>
  );
}

/** Backups and programs get a picture that is stored, and nobody waits for that one here. */
const STORE_PICTURE_AFTER = 5_000;

/**
 * A mindmap is drawn anew whenever it is shown, because it depends on more than what is stored with it: what its concepts are called
 * now, and how they are connected.
 */
function MindmapView({
  drawing,
  caption,
  width,
  onOpen,
}: Omit<DrawingViewProps, 'id'> & { drawing: Drawing }) {
  const { id, content } = drawing;
  const knowledge = useKnowledge();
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
  const description = caption || content.plainText.replaceAll('\n', ', ').slice(0, 200);
  return (
    <button
      type="button"
      onClick={onOpen ?? (() => openDrawing(id))}
      data-picture-of={id}
      aria-label={description ? `Open mindmap: ${description}` : 'Open mindmap'}
      className="mindmap-picture block max-w-full cursor-pointer rounded-md text-left outline-none hover:ring-1 hover:ring-line-strong focus-visible:ring-2 focus-visible:ring-accent"
      style={{ width: isEmpty ? undefined : width }}
    >
      {isEmpty ? (
        <span className="flex h-24 w-80 max-w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-fg-muted">
          <Network size={16} aria-hidden /> Empty mindmap. Click to begin.
        </span>
      ) : hasFont ? (
        <MapPicture content={content} knowledge={knowledge} colors={PAGE_COLORS} />
      ) : (
        <div className="h-40 w-80 max-w-full rounded-md bg-hover" />
      )}
    </button>
  );
}
