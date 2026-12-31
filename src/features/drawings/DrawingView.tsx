import { PenTool } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hasCurrentPreview, retryDrawing, useDrawing } from '@/data';
import type { Drawing, DrawingPreview, Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Loading } from '@/shared/ui/feedback';
import { openDrawing, useOpenDrawing } from './drawing-session';
import { canDraw } from './engines';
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
          <Picture drawing={entry.value} caption={caption} width={width} onOpen={onOpen} />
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
