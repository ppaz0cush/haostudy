import { Ellipsis, Plus } from 'lucide-react';
import { selectAdjacency, useEntities } from '@/data';
import { connectionPhrase, type ColorName, type Concept, type Connection } from '@/domain';
import { lineMenu, showLineNote } from '@/features/drawings';
import { PeekLink } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';
import { FoldingSection } from '@/shared/ui/FoldingSection';
import { openMenu } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';
import { nameOf } from '../concept-actions';
import { openLinePicker } from './LinePicker';

const NONE: readonly Connection[] = [];

interface Line {
  connection: Connection;
  other: Concept;
}

/** Everything that a concept is connected with, in both directions and grouped by how. */
export default function LinesSection({ concept }: { concept: Concept }) {
  const connections = useEntities(selectAdjacency).get(concept.id) ?? NONE;
  const concepts = useEntities((state) => state.concepts);
  const kinds = useEntities((state) => state.relationshipTypes);

  const groups = new Map<string, { tone: ColorName; order: number; lines: Line[] }>();
  for (const connection of connections) {
    const other = concepts.get(connection.otherId);
    if (!other) continue;
    const { relationship, outgoing } = connection;
    const kind = kinds.get(relationship.typeId);
    const phrase = connectionPhrase({ ...relationship, label: '' }, kind, outgoing);
    const group = groups.get(phrase) ?? {
      tone: kind?.color ?? 'gray',
      order: (kind?.order ?? 99) * 2 + (outgoing ? 0 : 1),
      lines: [],
    };
    group.lines.push({ connection, other });
    groups.set(phrase, group);
  }

  return (
    <FoldingSection
      id="lines"
      title="Lines"
      count={connections.length}
      action={
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          aria-haspopup="dialog"
          onClick={({ currentTarget }) => openLinePicker(currentTarget, concept.id)}
        >
          Add a line
        </Button>
      }
    >
      {[...groups]
        .toSorted(([, a], [, b]) => a.order - b.order)
        .map(([phrase, { tone, lines }]) => (
          <section key={phrase} className="mb-2">
            <h4 className="flex items-center gap-1.5 text-xs text-fg-faint">
              <Dot tone={tone} className="size-1.5" />
              {phrase}
            </h4>
            <ul>
              {lines
                .toSorted((a, b) => a.other.title.localeCompare(b.other.title))
                .map((line) => (
                  <LineRow key={line.connection.relationship.id} {...line} />
                ))}
            </ul>
          </section>
        ))}
    </FoldingSection>
  );
}

function LineRow({ connection: { relationship }, other }: Line) {
  const { id, label, note } = relationship;
  return (
    <li
      className="group -mx-1.5 flex min-h-7 items-center gap-2 rounded-md px-1.5 hover:bg-hover"
      onContextMenu={(event) => {
        event.preventDefault();
        const at = { x: event.clientX, y: event.clientY };
        openMenu(at, lineMenu(id, at));
      }}
    >
      <PeekLink item={{ type: 'concept', id: other.id }} className="min-w-0 truncate">
        {nameOf(other)}
      </PeekLink>
      {label && <span className="min-w-0 truncate text-fg-faint">{label}</span>}
      {note && (
        <button
          type="button"
          aria-label="Note on this line"
          onPointerEnter={({ currentTarget }) => showLineNote(id, currentTarget, false)}
          onClick={({ currentTarget }) => showLineNote(id, currentTarget, true)}
          className="flex size-5 shrink-0 items-center justify-center"
        >
          <span className="size-1.5 rounded-full bg-accent" />
        </button>
      )}
      <IconButton
        icon={Ellipsis}
        size="sm"
        label="Change line"
        aria-haspopup="menu"
        onClick={({ currentTarget }) => openMenu(currentTarget, lineMenu(id, currentTarget))}
        className="ml-auto opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
      />
    </li>
  );
}
