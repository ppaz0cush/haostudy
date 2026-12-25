import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import type { Concept, Id } from '@/domain';
import { STATUS_CHOICES } from '@/features/knowledge';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { choiceOf } from '@/shared/ui/choices';
import { openMenu } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';
import { scrollToSection } from './scroll-to-section';

interface FundamentalsOutlineProps {
  items: readonly Concept[];
  /** The element that scrolls the sections marked with `data-concept`. */
  scroller: RefObject<HTMLDivElement | null>;
  onChoose: (anchor: HTMLElement) => void;
  onChange: (ids: readonly Id[], label: string) => void;
}

/** Table of contents. Entries are dragged, or moved from their context menu, to reorder them. */
export function FundamentalsOutline({
  items,
  scroller,
  onChoose,
  onChange,
}: FundamentalsOutlineProps) {
  const ids = items.map(({ id }) => id);
  const currentId = useCurrentSection(scroller);
  const [dragging, setDragging] = useState<{ id: Id; order: readonly Id[] } | null>(null);
  const byId = new Map(items.map((item) => [item.id, item]));

  const moved = (order: readonly Id[], id: Id, index: number) => {
    const next = order.filter((other) => other !== id);
    next.splice(index, 0, id);
    return next;
  };

  return (
    <nav aria-label="Fundamentals" className="sticky top-5 w-56 shrink-0 @max-3xl:hidden">
      <ol className="max-h-[calc(100vh-11rem)] overflow-y-auto">
        {(dragging?.order ?? ids).map((id, index) => {
          const concept = byId.get(id);
          if (!concept) return null;
          const status = choiceOf(STATUS_CHOICES, concept.status);
          return (
            <li
              key={id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                setDragging({ id, order: ids });
              }}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                if (dragging.id === id) return;
                setDragging({ ...dragging, order: moved(dragging.order, dragging.id, index) });
              }}
              onDragEnd={() => {
                if (dragging && dragging.order.join() !== ids.join()) {
                  onChange(dragging.order, 'Reorder fundamentals');
                }
                setDragging(null);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu({ x: event.clientX, y: event.clientY }, [
                  {
                    label: 'Move up',
                    icon: ArrowUp,
                    disabled: index === 0,
                    onSelect: () => onChange(moved(ids, id, index - 1), 'Reorder fundamentals'),
                  },
                  {
                    label: 'Move down',
                    icon: ArrowDown,
                    disabled: index === ids.length - 1,
                    onSelect: () => onChange(moved(ids, id, index + 1), 'Reorder fundamentals'),
                  },
                  { type: 'separator' },
                  {
                    label: 'Remove from fundamentals',
                    icon: X,
                    onSelect: () =>
                      onChange(
                        ids.filter((other) => other !== id),
                        'Remove from fundamentals',
                      ),
                  },
                ]);
              }}
              className={cn(dragging?.id === id && 'opacity-50')}
            >
              <button
                type="button"
                aria-current={id === currentId}
                onClick={() => {
                  const section = scroller.current?.querySelector<HTMLElement>(
                    `[data-concept="${id}"]`,
                  );
                  if (scroller.current && section) scrollToSection(scroller.current, section);
                }}
                className={cn(
                  'flex min-h-7 w-full items-center gap-2.5 rounded-md px-2 py-1 text-left leading-tight text-fg-muted hover:bg-hover hover:text-fg',
                  id === currentId && 'bg-active text-fg',
                )}
              >
                <span title={status.label} className="flex">
                  <Dot tone={status.tone ?? 'gray'} />
                </span>
                {concept.title}
              </button>
            </li>
          );
        })}
      </ol>
      <Button
        size="sm"
        variant="ghost"
        icon={Plus}
        className="mt-1"
        onClick={(event) => onChoose(event.currentTarget)}
      >
        Choose concepts
      </Button>
    </nav>
  );
}

/** The section that is being read: the last one that starts near or above the top. */
function useCurrentSection(scroller: RefObject<HTMLDivElement | null>): Id | undefined {
  const [current, setCurrent] = useState<Id | undefined>();
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const update = () => {
      const top = element.getBoundingClientRect().top + 90;
      const sections = [...element.querySelectorAll<HTMLElement>('[data-concept]')];
      const reached = sections.findLast((section) => section.getBoundingClientRect().top <= top);
      setCurrent((reached ?? sections[0])?.dataset.concept);
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    return () => element.removeEventListener('scroll', update);
  }, [scroller]);
  return current;
}
