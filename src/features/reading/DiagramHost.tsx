import { useState, type ReactNode } from 'react';
import { placeInDiagram, type Diagram, type Id } from '@/domain';
import { closeDiagram, useOpenDiagram, type TextPlace } from '@/features/documents';
import { useCloseWithBack } from '@/features/drawings';
import { Button } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { DiagramPane } from './DiagramPane';
import { Modes } from './Modes';
import { layerAt, useTextAccess } from './text-access';

/**
 * Shows the open diagram on top of everything, as drawings are shown: in the side panel, for answers and for whatever else has no room beside its text. `notice` is
 * what the app has to say while it is covered.
 */
export function DiagramHost({ notice }: { notice: ReactNode }) {
  const open = useOpenDiagram((state) => state.open);
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal
      aria-label="Diagram"
      data-overlay="full"
      className="fixed inset-0 z-30 flex flex-col bg-bg"
    >
      {notice}
      <ErrorBoundary onClose={closeDiagram}>
        <OpenDiagram key={open.diagram.id} {...open} />
      </ErrorBoundary>
    </div>
  );
}

interface OpenDiagramProps {
  diagram: Diagram;
  blockId: Id;
  place: TextPlace | null;
}

function OpenDiagram({ diagram: opened, blockId, place }: OpenDiagramProps) {
  const text = useTextAccess(place);
  const [target, setTarget] = useState<{ blockId: Id; boxId: string | null }>({
    blockId,
    boxId: null,
  });
  const [lastLayer, setLastLayer] = useState<Id | null>(null);
  useCloseWithBack(closeDiagram);
  // A text that can only be read, such as an earlier version, is not looked up again.
  const found = text.change
    ? placeInDiagram(text.blocks, target.blockId)
    : { diagram: opened, note: opened.notes.find((note) => note.blockId === target.blockId) };
  const diagram = found?.diagram;
  const layer =
    diagram &&
    (layerAt(diagram, target.blockId) ?? layerAt(diagram, lastLayer) ?? diagram.layers[0]);
  if (layer && layer.blockId !== lastLayer) setLastLayer(layer.blockId);
  const done = (
    <Button variant="primary" onClick={closeDiagram}>
      Done
    </Button>
  );
  if (!diagram || !layer) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-fg-muted">
        This diagram is no longer in the text
        {done}
      </div>
    );
  }
  return (
    <DiagramPane
      text={text}
      diagram={diagram}
      layer={layer}
      note={found.note}
      boxId={target.boxId}
      onGo={(next = diagram.id, boxId) => setTarget({ blockId: next, boxId: boxId ?? null })}
      onRead={closeDiagram}
      onLeave={closeDiagram}
      onDrawn={() => place?.onEdited?.()}
      trailing={
        <>
          {text.change && <Modes />}
          {done}
        </>
      }
    />
  );
}
