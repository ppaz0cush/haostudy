import { createReactBlockSpec } from '@blocknote/react';
import { ChevronRight, Maximize2, Workflow } from 'lucide-react';
import { createContext, use, useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { homeOf, useWiki } from '@/data';
import { DIAGRAM_BLOCK, layersOf, type Id } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { IconButton } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';
import { copyDiagram } from './diagrams';
import { layerCount, LayerNumber, layerTab, useFigures } from './layer-look';

/** Whose text it is. */
export const TextOwner = createContext<Id | null>(null);

/** A diagram within the text of an article. The block only knows its id. */
export const createDiagramBlock = createReactBlockSpec(
  { type: DIAGRAM_BLOCK, content: 'none', propSchema: { diagramId: { default: '' } } },
  {
    render: ({ block, editor }) => (
      <DiagramBlock
        diagramId={block.props.diagramId}
        onCopied={(diagramId) => {
          if (!editor.getBlock(block.id)) return;
          // Not a step of its own: undo takes away what was pasted, and does not bring back the diagram of somebody else.
          editor.transact((transaction) => {
            transaction.setMeta('addToHistory', false);
            editor.updateBlock(block.id, { props: { diagramId } });
          });
        }}
      />
    ),
    toExternalHTML: ({ block }) => (
      <p>{useWiki.getState().diagrams.get(block.props.diagramId)?.name ?? 'Diagram'}</p>
    ),
  },
);

/** Pasted into another article, or inserted with a template, it shows a copy of its own. */
function DiagramBlock({ diagramId, onCopied }: { diagramId: Id; onCopied: (id: Id) => void }) {
  const ownerId = use(TextOwner);
  const homeId = ownerId && homeOf(ownerId);
  const belongsTo = useWiki((state) => state.diagrams.get(diagramId)?.ownerId);
  const isForeign = homeId !== null && belongsTo !== undefined && belongsTo !== homeId;
  const foreignId = isForeign ? diagramId : null;
  const copy = useEffectEvent((id: Id) => {
    copyDiagram(id, homeId!).then(onCopied, (error: unknown) =>
      toast({ title: 'The diagram could not be copied', description: reasonOf(error) }),
    );
  });
  useEffect(() => {
    if (foreignId) copy(foreignId);
  }, [foreignId]);
  return <DiagramFigure diagramId={diagramId} />;
}

/** A diagram with its layers as tabs. A click on the picture opens it. */
export function DiagramFigure({ diagramId }: { diagramId: Id }) {
  const navigate = useNavigate();
  const diagram = useWiki((state) => state.diagrams.get(diagramId));
  const layers = layersOf(useWiki((state) => state.layers).values(), diagramId);
  const chosen = useFigures((state) => state.layers[diagramId]);
  const isFolded = useFigures((state) => state.folded.includes(diagramId));
  const layer = layers.find(({ id }) => id === chosen) ?? layers[0];
  if (!diagram || !layer) {
    return (
      <figure
        contentEditable={false}
        className="w-full rounded-md border border-dashed border-line-strong px-3 py-2 text-fg-muted"
      >
        This diagram was deleted
      </figure>
    );
  }
  const { ownerId, ownerType, name } = diagram;
  const open =
    ownerType === 'article'
      ? () => void navigate(routes.article(ownerId, { diagramId, layerId: layer.id }))
      : undefined;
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
          {open && <IconButton size="sm" icon={Maximize2} label="Open diagram" onClick={open} />}
        </div>
        {!isFolded && layers.length > 1 && (
          <div role="group" aria-label="Layers" className="flex flex-wrap gap-1.5 px-2 pb-2">
            {layers.map(({ id, name: layerName }, index) => {
              const isCurrent = id === layer.id;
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
            {...(open && { onOpen: open })}
          />
        </div>
      )}
    </figure>
  );
}
