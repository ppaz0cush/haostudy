import { createReactBlockSpec } from '@blocknote/react';
import { ChevronRight, Maximize2, Workflow } from 'lucide-react';
import { use, useMemo } from 'react';
import { DIAGRAM_BLOCK, readDiagram, type Diagram, type DocBlock } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { ShowsEverything } from './FoldedPart';
import { layerCount, LayerNumber, layerTab, useFigures } from './layer-look';
import { openDiagram, TextPlaceContext } from './open-diagram';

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
    render: ({ block }) => (
      <PackedDiagram id={block.id} name={block.props.name} inside={block.props.inside} />
    ),
    // For other programs. Within the app, everything in it is copied.
    toExternalHTML: ({ block }) => <p>{block.props.name || 'Diagram'}</p>,
  },
);

function PackedDiagram({ id, name, inside }: { id: string; name: string; inside: string }) {
  const diagram = useMemo(
    () => readDiagram({ id, type: DIAGRAM_BLOCK, props: { name }, children: readInside(inside) }),
    [id, name, inside],
  );
  return <DiagramFigure diagram={diagram} />;
}

/** A diagram with its layers as tabs. A click on the picture opens it. */
export function DiagramFigure({ diagram }: { diagram: Diagram }) {
  const place = use(TextPlaceContext);
  const showsNotes = use(ShowsEverything);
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
  const fold = () =>
    useFigures.setState(({ folded }) => ({
      folded: isFolded ? folded.filter((id) => id !== diagramId) : [...folded, diagramId],
    }));
  return (
    <figure
      contentEditable={false}
      data-diagram={diagramId}
      className="doc-diagram w-full min-w-0 overflow-hidden rounded-lg border border-line select-none"
    >
      <figcaption className="text-ui bg-panel">
        <div className="flex h-9 items-center gap-1 pr-1.5 pl-2">
          <button
            type="button"
            aria-expanded={!isFolded}
            onClick={fold}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <ChevronRight
              size={14}
              aria-hidden
              className={cn('shrink-0 text-fg-faint', !isFolded && 'rotate-90')}
            />
            <Workflow size={14} aria-hidden className="shrink-0 text-accent-solid" />
            <span className="min-w-0 truncate font-medium text-fg">{name}</span>
            <span className="shrink-0 text-xs text-fg-faint">{layerCount(layers.length)}</span>
          </button>
          {!showsNotes && (
            <IconButton size="sm" icon={Maximize2} label="Open diagram" onClick={open} />
          )}
        </div>
        {!isFolded && layers.length > 1 && (
          <div role="group" aria-label="Layers" className="flex flex-wrap gap-1.5 px-2 pb-2">
            {layers.map(({ blockId: id, name: layerName }, index) => {
              const isCurrent = id === layer.blockId;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() =>
                    useFigures.setState((state) => ({
                      layers: { ...state.layers, [diagramId]: id },
                    }))
                  }
                  className={cn(layerTab(isCurrent), 'max-w-60 px-1.5')}
                >
                  <LayerNumber index={index} isCurrent={isCurrent} />
                  <span className="truncate pr-1">{layerName}</span>
                </button>
              );
            })}
          </div>
        )}
      </figcaption>
      {!isFolded && (
        <div className="border-t border-line p-2">
          <DrawingView
            key={layer.drawingId}
            id={layer.drawingId}
            caption={layers.length > 1 ? `${name}, ${layer.name}` : name}
            onOpen={open}
          />
        </div>
      )}
    </figure>
  );
}
