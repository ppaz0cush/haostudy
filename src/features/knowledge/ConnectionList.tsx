import { Compass, Ellipsis, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { selectAdjacency, useEntities } from '@/data';
import { connectionPhrase, type ColorName, type Concept, type Connection } from '@/domain';
import { PeekLink, routes } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { Dot } from '@/shared/ui/Tag';
import { openConnectionMenu } from './connection-actions';
import { openConnectionPicker } from './ConnectionPicker';

const NONE: readonly Connection[] = [];

/** Everything a concept is connected to, on all boards, grouped by kind of connection. */
export function ConnectionList({ concept: { id: conceptId } }: { concept: Concept }) {
  const connections = useEntities(selectAdjacency).get(conceptId) ?? NONE;
  const concepts = useEntities((state) => state.concepts);
  const types = useEntities((state) => state.relationshipTypes);

  const groups = new Map<
    string,
    { tone: ColorName; order: number; items: { connection: Connection; concept: Concept }[] }
  >();
  for (const connection of connections) {
    const concept = concepts.get(connection.otherId);
    if (!concept) continue;
    const { relationship, outgoing } = connection;
    const type = types.get(relationship.typeId);
    const phrase = connectionPhrase({ ...relationship, label: '' }, type, outgoing);
    const group = groups.get(phrase) ?? {
      tone: type?.color ?? 'gray',
      order: (type?.order ?? 99) * 2 + (outgoing ? 0 : 1),
      items: [],
    };
    group.items.push({ connection, concept });
    groups.set(phrase, group);
  }

  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5">
        <Button
          size="sm"
          icon={Plus}
          onClick={(event) => openConnectionPicker(event.currentTarget, { conceptId })}
        >
          Connect
        </Button>
        {connections.length > 0 && (
          <Link
            to={routes.explore(conceptId)}
            className="flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium text-fg-muted hover:bg-hover hover:text-fg"
          >
            <Compass size={13} aria-hidden /> Explore
          </Link>
        )}
      </div>
      {groups.size === 0 ? (
        <EmptyState
          title="Not connected yet"
          description="Connect this concept to others to find it while exploring."
          className="py-6"
        />
      ) : (
        [...groups]
          .toSorted(([, a], [, b]) => a.order - b.order)
          .map(([phrase, { tone, items }]) => (
            <section key={phrase} className="mb-2.5">
              <h4 className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-fg-faint">
                <Dot tone={tone} className="size-1.5" />
                {phrase}
              </h4>
              <ul>
                {items
                  .toSorted((a, b) => a.concept.title.localeCompare(b.concept.title))
                  .map(({ connection, concept }) => (
                    <li
                      key={connection.relationship.id}
                      className="group -mx-1.5 flex min-h-7 items-center gap-2 rounded-md px-1.5 hover:bg-hover"
                      onContextMenu={(event) => {
                        event.preventDefault();
                        openConnectionMenu(connection.relationship.id, {
                          x: event.clientX,
                          y: event.clientY,
                        });
                      }}
                    >
                      <PeekLink
                        item={{ type: 'concept', id: concept.id }}
                        className="shrink-0 truncate font-medium"
                      >
                        {concept.title}
                      </PeekLink>
                      <span className="min-w-0 flex-1 truncate text-fg-faint">
                        {connection.relationship.label || concept.description}
                      </span>
                      <IconButton
                        icon={Ellipsis}
                        size="sm"
                        label="Edit connection"
                        onClick={(event) =>
                          openConnectionMenu(connection.relationship.id, event.currentTarget)
                        }
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      />
                    </li>
                  ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}
