import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  arrowsIn,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  nodesIn,
  readElements,
  type Id,
  type Relationship,
  type RelationshipType,
} from '@/domain';
import { useReaderParts } from '@/features/documents/reader';
import {
  GraphSvg,
  MapPicture,
  originOf,
  PAGE_COLORS,
  placeSigns,
  showNoteOn,
  SignShapes,
  urlOf,
  useFont,
  type OpenConcept,
} from '@/features/drawings/reader';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { IconButton } from '@/shared/ui/Button';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import { readDrawing, type ShownDrawing } from './content';

interface PublicDrawingProps {
  id: Id;
  caption: string;
  width: number | undefined;
}

/** A drawing on the page for strangers. A click shows it in the whole window, in its own size: a large one is too small to be read in the width of the text. */
export function PublicDrawing({ id, caption, width }: PublicDrawingProps) {
  const { value: shown, problem, reload } = useLoaded(id, readDrawing);
  const [isLarge, setLarge] = useState(false);
  if (!shown) {
    return problem ? (
      <LoadProblem reason={problem} onRetry={reload} />
    ) : (
      <div className="h-40 rounded-md bg-hover" />
    );
  }
  if (shown.content.scene === null) return null;
  const picture = <Picture shown={shown} caption={caption} />;
  const name = caption || 'drawing';
  return (
    <>
      <div className="relative w-fit max-w-full" style={{ width }}>
        <button
          type="button"
          aria-label={`Show large: ${name}`}
          onClick={() => setLarge(true)}
          className="absolute inset-0 size-full cursor-zoom-in rounded-md hover:ring-1 hover:ring-line-strong"
        />
        <div className="drawing-picture relative">{picture}</div>
      </div>
      {isLarge && (
        <Large name={name} onClose={() => setLarge(false)}>
          {picture}
        </Large>
      )}
    </>
  );
}

function Large({
  name,
  onClose,
  children,
}: {
  name: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      // Everything behind it is out of reach, and Escape closes it.
      ref={(element) => {
        if (element && !element.open) element.showModal();
      }}
      aria-label={name}
      onClose={onClose}
      className="m-0 size-full max-h-none max-w-none overflow-auto bg-bg text-fg"
    >
      <div className="m-auto w-max p-8 [&_svg]:max-w-none">{children}</div>
      <IconButton
        icon={X}
        label="Close"
        variant="default"
        autoFocus
        onClick={onClose}
        className="fixed top-3 right-3"
      />
    </dialog>
  );
}

const openPublic: OpenConcept = (id, { ctrlKey, metaKey }) => {
  if (ctrlKey || metaKey) window.open(`/${id}`, '_blank', 'noopener');
  else window.location.assign(`/${id}`);
};

const NEVER = { createdAt: '', updatedAt: '' };
/** What the pictures of the app look up in its store. Here, it is what the server has sent along. */
const knowledgeIn = ({ concepts, lines, kinds }: ShownDrawing) => ({
  // Without its name: the server has written it into the drawing.
  concepts: new Map(concepts.map(({ id }) => [id, { title: '', topicIds: [] }])),
  topics: new Map(),
  relationships: new Map<Id, Relationship>(lines.map((line) => [line.id, { ...line, ...NEVER }])),
  relationshipTypes: new Map<Id, RelationshipType>(
    kinds.map((kind, order) => [kind.id, { ...kind, ...NEVER, directed: true, order }]),
  ),
});

function Picture({ shown, caption }: { shown: ShownDrawing; caption: string }) {
  const [knowledge] = useState(() => knowledgeIn(shown));
  const hasFont = useFont();
  const { content, lines } = shown;
  const onNote = (drawnId: string, anchor: Element) => {
    const drawn = [...nodesIn(content), ...arrowsIn(content)].find((one) => one.id === drawnId);
    const line = lines.find((one) => one.id === drawnId);
    showNoteOn(drawn?.text ?? line?.label ?? '', {
      anchor,
      value: drawn?.note ?? line?.note,
      readOnly: true,
    });
  };
  const signs = { onNote, onOpen: openPublic };
  const given = { content: { formatVersion: 1, plainText: '', ...content }, knowledge, ...signs };
  switch (content.format) {
    case GRAPH_FORMAT:
      return hasFont ? <GraphSvg {...given} colors={PAGE_COLORS} /> : <Loading />;
    case MINDMAP_FORMAT:
      return hasFont ? <MapPicture {...given} colors={PAGE_COLORS} /> : <Loading />;
    default:
      return <ExcalidrawPicture shown={shown} caption={caption} {...signs} />;
  }
}

function ExcalidrawPicture({
  shown: { content, concepts, picture },
  caption,
  onNote,
  onOpen,
}: {
  shown: ShownDrawing;
  caption: string;
  onNote: (drawnId: string, anchor: Element) => void;
  onOpen: OpenConcept;
}) {
  const { theme } = useReaderParts();
  const { svg, width, height } = picture!;
  const { value: url } = useLoaded(theme, (present) => urlOf(svg, present));
  const origin = originOf(svg);
  return (
    <>
      <img src={url} alt={caption || 'Drawing'} {...{ width, height }} className="h-auto" />
      {origin && (
        <svg
          viewBox={`${origin.x} ${origin.y} ${width} ${height}`}
          className="absolute inset-0 size-full overflow-visible"
        >
          {placeSigns(readElements(content.scene), (conceptId) =>
            concepts.some(({ id }) => id === conceptId),
          ).map(({ id, ...sign }) => (
            <SignShapes
              key={id}
              {...sign}
              onNote={(anchor) => onNote(id, anchor)}
              onOpen={onOpen}
            />
          ))}
        </svg>
      )}
    </>
  );
}
