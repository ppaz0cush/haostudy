import { useEntities } from '@/data';
import type { Id } from '@/domain';
import type { ConceptNode } from '@/features/graph-canvas';
import { cn } from '@/shared/lib/cn';
import { Dot } from '@/shared/ui/Tag';

const MAX_TOPICS = 7;

interface TopicLegendProps {
  nodes: readonly ConceptNode[];
  value: Id | null;
  onChange: (topicId: Id | null) => void;
}

/** The topics on the canvas, most frequent first. Choosing one highlights its concepts. */
export function TopicLegend({ nodes, value, onChange }: TopicLegendProps) {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const counts = new Map<Id, number>();
  for (const node of nodes) {
    for (const id of concepts.get(node.id)?.topicIds ?? []) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const shown = [...counts].toSorted((a, b) => b[1] - a[1]).slice(0, MAX_TOPICS);
  if (shown.length < 2) return null;
  return (
    <ul
      aria-label="Highlight a topic"
      // Topics that do not fit wrap into the clipped second line.
      className="absolute bottom-3 left-1/2 z-10 flex h-7 max-w-[calc(100%-24rem)] -translate-x-1/2 flex-wrap gap-0.5 overflow-hidden rounded-lg bg-raised p-0.5 shadow-popup max-lg:hidden"
    >
      {shown.map(([id, count]) => {
        const topic = topics.get(id);
        if (!topic) return null;
        return (
          <li key={id}>
            <button
              type="button"
              aria-pressed={value === id}
              onClick={() => onChange(value === id ? null : id)}
              className={cn(
                'flex h-6 items-center gap-1.5 rounded-md px-2 text-xs whitespace-nowrap text-fg-muted hover:bg-hover hover:text-fg',
                value === id && 'bg-active text-fg',
              )}
            >
              <Dot tone={topic.color} />
              {topic.name}
              <span className="text-fg-faint">{count}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
