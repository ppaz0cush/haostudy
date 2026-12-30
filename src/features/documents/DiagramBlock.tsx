import { createReactBlockSpec } from '@blocknote/react';
import { Workflow } from 'lucide-react';
import { createContext, use, useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { homeOf, useWiki } from '@/data';
import { DIAGRAM_BLOCK, layersOf, type Id } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { routes } from '@/navigation';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { copyDiagram } from './diagrams';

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

/** The first layer as a picture. A click opens the diagram. */
export function DiagramFigure({ diagramId }: { diagramId: Id }) {
  const navigate = useNavigate();
  const diagram = useWiki((state) => state.diagrams.get(diagramId));
  const layers = layersOf(useWiki((state) => state.layers).values(), diagramId);
  const [first] = layers;
  if (!diagram || !first) {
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
  const open = (layerId?: Id) =>
    void navigate(routes.article(ownerId, { diagramId, ...(layerId && { layerId }) }));
  const isInArticle = ownerType === 'article';
  return (
    <figure
      contentEditable={false}
      data-diagram={diagramId}
      className="doc-diagram w-full min-w-0 rounded-lg border border-line p-2 select-none"
    >
      <figcaption className="text-ui mb-1.5 flex min-w-0 items-center gap-2 text-fg-muted">
        <Workflow size={14} aria-hidden className="shrink-0" />
        <span className="min-w-0 truncate font-medium text-fg">{name}</span>
        <span className="ml-auto flex min-w-0 gap-0.5 overflow-hidden">
          {isInArticle &&
            layers.length > 1 &&
            layers.map((layer) => (
              <button
                key={layer.id}
                type="button"
                className="truncate rounded px-1.5 py-0.5 text-xs hover:bg-hover hover:text-fg"
                onClick={() => open(layer.id)}
              >
                {layer.name}
              </button>
            ))}
        </span>
      </figcaption>
      <DrawingView
        id={first.drawingId}
        caption={name}
        {...(isInArticle && { onOpen: () => open() })}
      />
    </figure>
  );
}
