import { Link2, Plus, Unlink } from 'lucide-react';
import { useEntities } from '@/data';
import type { Board } from '@/domain';
import type { SelectedShapes } from '@/features/drawings';
import { linkTarget, routes } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';
import { conceptNamed, createLinkedConcept, onBoard } from './link-picker';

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
          onClick={() =>
            words ? onCreated(createLinkedConcept(onBoard(board), words)) : onChoose()
          }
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
