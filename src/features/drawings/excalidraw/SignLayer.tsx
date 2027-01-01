import { useEntities } from '@/data';
import type { SceneElement } from '@/domain';
import { Signs } from '../nodes/Signs';
import { placeSigns } from './concept-links';

/** The signs lie over the canvas, and are no part of what was drawn. Whoever shows them moves the whole layer along with the canvas (`ref`), without drawing them again. */
export function SignLayer({
  ref,
  elements,
  onNote,
  onOpened,
}: {
  ref: React.Ref<SVGSVGElement>;
  elements: ReadonlyMap<string, SceneElement>;
  onNote: (id: string, anchor: Element, isWriting: boolean) => void;
  onOpened: (id: string) => void;
}) {
  const concepts = useEntities((state) => state.concepts);
  return (
    <div className="pointer-events-none absolute inset-0 z-3 overflow-hidden">
      <svg ref={ref} className="absolute top-0 left-0 size-px origin-top-left overflow-visible">
        {placeSigns(elements, (id) => concepts.has(id)).map(({ id, ...signs }) => (
          <Signs
            key={id}
            {...signs}
            onNote={(anchor, isWriting) => onNote(id, anchor, isWriting)}
            onOpened={() => onOpened(id)}
          />
        ))}
      </svg>
    </div>
  );
}
