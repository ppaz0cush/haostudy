import { Link2, Plus, Unlink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useEntities } from '@/data';
import type { Board } from '@/domain';
import type { DrawnSelection, SelectedShapes } from '@/features/drawings';
import { linkTarget, routes } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';
import { conceptNamed, createLinkedConcept } from './link-picker';

const GAP = 12;
/** Room for the tools of the canvas along its upper and lower edge. */
const EDGE = { top: 68, bottom: 60, side: 8 };

/** Stands below what is selected, or above when there is no room, and follows it in every frame. So its content must not change with that. */
export function LinkBar({ box, children }: { box: DrawnSelection['box']; children: ReactNode }) {
  const [room, setRoom] = useState({ width: 0, height: 0, right: 0, bottom: 0 });
  const below = box.bottom + GAP;
  const above = box.top - GAP - room.height;
  const isBelow = below + room.height <= room.bottom - EDGE.bottom || above < EDGE.top;
  return (
    <div
      ref={(bar) => {
        const canvas = bar?.offsetParent;
        if (!bar || !canvas) return;
        const observer = new ResizeObserver(() =>
          setRoom({
            width: bar.offsetWidth,
            height: bar.offsetHeight,
            right: canvas.clientWidth,
            bottom: canvas.clientHeight,
          }),
        );
        observer.observe(bar);
        observer.observe(canvas);
        return () => observer.disconnect();
      }}
      role="toolbar"
      aria-label="Link"
      className="absolute z-10 flex max-w-96 items-center gap-1 rounded-lg bg-raised p-1 shadow-popup"
      style={{
        left: clamp(box.left, EDGE.side, room.right - room.width - EDGE.side),
        top: clamp(isBelow ? below : above, EDGE.top, room.bottom - room.height - EDGE.bottom),
        visibility: room.width === 0 ? 'hidden' : undefined,
      }}
    >
      {children}
    </div>
  );
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

interface LinkActionsProps {
  board: Board;
  shapes: SelectedShapes;
  /** Null takes the link away. */
  onLink: (link: string | null) => void;
  onCreated: (link: string) => void;
  onOpen: (link: string) => void;
  onChoose: () => void;
}

/** What is selected leads to a concept or question, or can. */
export function LinkActions({
  board,
  shapes: { words, link },
  onLink,
  onCreated,
  onOpen,
  onChoose,
}: LinkActionsProps) {
  const concepts = useEntities((state) => state.concepts);
  const questions = useEntities((state) => state.questions);
  if (link) {
    const target = linkTarget(link);
    const found =
      target && (target.type === 'concept' ? concepts.get(target.id) : questions.get(target.id));
    return (
      <>
        <Button size="sm" variant="ghost" className="min-w-0" onClick={() => onOpen(link)}>
          <span className="truncate">
            {found ? found.title : target ? `This ${target.type} no longer exists` : link}
          </span>
        </Button>
        <Button size="sm" variant="ghost" onClick={onChoose}>
          Change
        </Button>
        <IconButton size="sm" icon={Unlink} label="Remove link" onClick={() => onLink(null)} />
      </>
    );
  }
  const existing = conceptNamed(concepts, words);
  return (
    <>
      {existing ? (
        <Button
          size="sm"
          variant="ghost"
          icon={Link2}
          className="min-w-0"
          onClick={() => onLink(routes.concept(existing.id))}
        >
          <span className="truncate">Link to “{existing.title}”</span>
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          onClick={() => (words ? onCreated(createLinkedConcept(board, words)) : onChoose())}
        >
          Create concept
        </Button>
      )}
      <Button size="sm" variant="ghost" icon={existing ? undefined : Link2} onClick={onChoose}>
        {existing ? 'Another…' : 'Link to…'}
      </Button>
    </>
  );
}
