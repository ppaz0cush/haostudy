import { PenTool } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hasCurrentPreview, retryDrawing, useDrawing } from '@/data';
import type { Drawing, Id } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { useResolvedTheme } from '@/shared/preferences';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { openDrawing, useOpenDrawing } from './drawing-session';
import { pictureUrl, updatePicture } from './picture';
import { Unavailable } from './Unavailable';

interface DrawingViewProps {
  id: Id;
  caption: string;
  /** Unset for the natural size of the drawing. */
  width?: number | undefined;
}

/** The picture of a drawing. Clicking it opens the canvas. */
export function DrawingView({ id, caption, width }: DrawingViewProps) {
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
          <Picture drawing={entry.value} caption={caption} width={width} />
        </ErrorBoundary>
      );
  }
}

/** Shows the last picture that there is, and has it updated when it is outdated. */
function usePicture(drawing: Drawing): { url: string | null; problem: string | null } {
  const { id, content, preview } = drawing;
  const theme = useResolvedTheme();
  const isBeingEdited = useOpenDrawing((state) => state.id === id);
  const isOutdated = content.scene !== null && !isBeingEdited && !hasCurrentPreview(drawing);
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!isOutdated) return;
    updatePicture(id).catch((error: unknown) => setProblem(reasonOf(error)));
  }, [id, isOutdated]);

  useEffect(() => {
    if (!preview) return;
    let current = true;
    const load = async () => {
      try {
        const next = await pictureUrl(preview, theme);
        if (!current) return;
        setUrl(next);
        setProblem(null);
      } catch {
        await updatePicture(id, { isLost: true });
      }
    };
    load().catch((error: unknown) => current && setProblem(reasonOf(error)));
    return () => {
      current = false;
    };
  }, [id, preview, theme]);

  return { url, problem };
}

function Picture({ drawing, caption, width }: Omit<DrawingViewProps, 'id'> & { drawing: Drawing }) {
  const { id, content, preview } = drawing;
  const { url, problem } = usePicture(drawing);
  const isEmpty = content.scene === null;
  const description = caption || content.plainText.replaceAll('\n', ', ').slice(0, 200);
  return (
    <button
      type="button"
      onClick={() => openDrawing(id)}
      data-picture-of={id}
      aria-label={description ? `Open drawing: ${description}` : 'Open drawing'}
      className="block max-w-full cursor-pointer rounded-md text-left outline-none hover:ring-1 hover:ring-line-strong focus-visible:ring-2 focus-visible:ring-accent"
      style={{ width: isEmpty || !preview ? undefined : (width ?? preview.width) }}
    >
      {isEmpty ? (
        <span className="flex h-24 w-80 max-w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-fg-muted">
          <PenTool size={16} aria-hidden /> Empty drawing. Click to draw.
        </span>
      ) : url && preview ? (
        <img
          src={url}
          alt={description}
          width={preview.width}
          height={preview.height}
          draggable={false}
          className="h-auto w-full"
        />
      ) : problem ? (
        <Unavailable message={`The picture could not be shown. ${problem}`} />
      ) : (
        <span className="block h-40 w-80 max-w-full rounded-md bg-hover" />
      )}
    </button>
  );
}
