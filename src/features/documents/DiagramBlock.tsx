import { createReactBlockSpec } from '@blocknote/react';
import { ChevronRight, Maximize2, Pencil, Workflow } from 'lucide-react';
import { use, useMemo, useState } from 'react';
import {
  DIAGRAM_BLOCK,
  readDiagram,
  resizeLayer,
  type Diagram,
  type DocBlock,
  type Id,
} from '@/domain';
import { DrawingView } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { ShowsEverything } from './FoldedPart';
import { useFigures } from './layer-look';
import {
  ChangeDiagramContext,
  openDiagram,
  TextPlaceContext,
  type PackedProps,
} from './open-diagram';
import { ResizablePicture } from './ResizablePicture';

/** The layers and notes of a diagram, which are one property in the editor. Somebody else can have put anything there. */
export function readInside(inside: unknown): DocBlock[] {
  try {
    const blocks: unknown = JSON.parse(String(inside));
    return Array.isArray(blocks) ? (blocks as DocBlock[]) : [];
  } catch {
    return [];
  }
}

/** A diagram within the text. `inside` only exists in the editor, see `toEditor`. */
export const createDiagramSpec = createReactBlockSpec(
  {
    type: DIAGRAM_BLOCK,
    content: 'none',
    propSchema: { name: { default: '' }, inside: { default: '[]' } },
  },
  {
    render: ({ block }) => <PackedDiagram id={block.id} {...block.props} />,
    // For other programs. Within the app, everything in it is copied.
    toExternalHTML: ({ block }) => <p>{block.props.name || 'Diagram'}</p>,
  },
);

function PackedDiagram({ id, name, inside }: PackedProps & { id: Id }) {
  const change = use(ChangeDiagramContext);
  const diagram = useMemo(
    () => readDiagram({ id, type: DIAGRAM_BLOCK, props: { name }, children: readInside(inside) }),
    [id, name, inside],
  );
  return (
    <DiagramFigure
      diagram={diagram}
      changes={
        change
          ? {
              rename: (next) => change(id, () => ({ name: next })),
              resize: (layerId, width) =>
                change(id, (now) => ({
                  inside: JSON.stringify(resizeLayer(readInside(now.inside), layerId, width)),
                })),
            }
          : null
      }
    />
  );
}

interface DiagramFigureProps {
  diagram: Diagram;
  /** Null where the text can only be read. */
  changes?: {
    rename: (name: string) => void;
    resize: (layerId: Id, width: number | undefined) => void;
  } | null;
}

/** A diagram with its name and all of its layers in one line, and the picture of one of them. A click on the picture opens it. */
export function DiagramFigure({ diagram, changes = null }: DiagramFigureProps) {
  const place = use(TextPlaceContext);
  const showsNotes = use(ShowsEverything);
  const [isRenaming, setRenaming] = useState(false);
  const { id: diagramId, layers } = diagram;
  const name = diagram.name || 'Diagram';
  const chosen = useFigures((state) => state.layers[diagramId]);
  const isFolded = useFigures((state) => state.folded.includes(diagramId));
  const layer = layers.find(({ blockId }) => blockId === chosen) ?? layers[0];
  if (!layer) {
    return (
      <figure
        contentEditable={false}
        className="w-full rounded-md border border-dashed border-line-strong px-3 py-2 text-fg-muted"
      >
        {name} has no layers
      </figure>
    );
  }
  const open = () => openDiagram(place, diagram, layer.blockId);
  const setFolded = (folds: boolean) =>
    useFigures.setState(({ folded }) => {
      const others = folded.filter((id) => id !== diagramId);
      return { folded: folds ? [...others, diagramId] : others };
    });
  const show = (layerId: Id) => {
    useFigures.setState((state) => ({ layers: { ...state.layers, [diagramId]: layerId } }));
    setFolded(false);
  };
  const picture = {
    id: layer.drawingId,
    caption: layers.length > 1 ? `${name}, ${layer.name}` : name,
    width: layer.width,
    onOpen: open,
  };
  return (
    <figure
      contentEditable={false}
      data-diagram={diagramId}
      className="doc-diagram w-full min-w-0 overflow-hidden rounded-lg border border-line select-none"
    >
      <figcaption
        className="text-ui flex min-h-9 items-start gap-1 bg-panel pr-1.5 pl-1"
        onContextMenu={(event) => {
          if (!changes || isRenaming) return;
          event.preventDefault();
          openMenu({ x: event.clientX, y: event.clientY }, [
            { label: 'Rename', icon: Pencil, onSelect: () => setRenaming(true) },
          ]);
        }}
      >
        <button
          type="button"
          aria-label={`Picture of ${name}`}
          aria-expanded={!isFolded}
          onClick={() => setFolded(!isFolded)}
          className="flex h-9 shrink-0 items-center gap-2 px-1"
        >
          <ChevronRight
            size={14}
            aria-hidden
            className={cn('text-fg-faint', !isFolded && 'rotate-90')}
          />
          <Workflow size={14} aria-hidden className="text-accent-solid" />
        </button>
        <div className="flex min-w-0 flex-1 flex-wrap items-center py-1">
          {isRenaming ? (
            <div className="w-60 max-w-full px-1 py-0.5">
              <InlineEdit
                label="Name of the diagram"
                value={name}
                required
                autoFocus
                onCommit={(next) => changes?.rename(next)}
                onDone={() => setRenaming(false)}
              />
            </div>
          ) : (
            <button
              type="button"
              title={changes ? 'Double click to rename' : undefined}
              // It never folds, because the second click of a double click would undo the first.
              onClick={() => setFolded(false)}
              onDoubleClick={() => changes && setRenaming(true)}
              onKeyDown={(event) => {
                if (event.key === 'F2' && changes) setRenaming(true);
              }}
              className="min-h-7 max-w-full px-1 text-left font-medium wrap-anywhere text-fg"
            >
              {name}:
            </button>
          )}
          <div role="group" aria-label="Layers" className="contents">
            {layers.map(({ blockId: id, name: layerName }, index) => {
              const isCurrent = !isFolded && id === layer.blockId;
              return (
                // The line only breaks behind a separator.
                <span key={id} className="flex max-w-full items-center">
                  <button
                    type="button"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => show(id)}
                    className={cn(
                      'min-h-7 min-w-0 rounded-md px-1.5 text-left wrap-anywhere hover:bg-hover hover:text-fg',
                      isCurrent && layers.length > 1
                        ? 'bg-accent-soft font-medium text-fg'
                        : 'text-fg-muted',
                    )}
                  >
                    {layerName || 'Layer'}
                  </button>
                  {index < layers.length - 1 && (
                    <span aria-hidden className="text-fg-faint">
                      |
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
        {!showsNotes && (
          <IconButton
            size="sm"
            icon={Maximize2}
            label="Open diagram"
            onClick={open}
            className="mt-1"
          />
        )}
      </figcaption>
      {!isFolded && (
        <div className="border-t border-line p-2">
          {changes ? (
            <ResizablePicture
              key={layer.blockId}
              {...picture}
              label="Width of the picture"
              onResized={(width) => changes.resize(layer.blockId, width)}
            />
          ) : (
            <DrawingView key={layer.blockId} {...picture} />
          )}
        </div>
      )}
    </figure>
  );
}
