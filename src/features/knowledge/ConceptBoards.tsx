import { Plus, Workflow } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { selectNodesByBoard, selectNodesByConcept, useEntities } from '@/data';
import type { BoardNode, Concept } from '@/domain';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { openBoardPicker } from './board-picker';

const NONE: readonly BoardNode[] = [];

/** The boards on which the concept is drawn. */
export function ConceptBoards({ concept: { id: conceptId } }: { concept: Concept }) {
  const nodes = useEntities(selectNodesByConcept).get(conceptId) ?? NONE;
  const nodesByBoard = useEntities(selectNodesByBoard);
  const boards = useEntities((state) => state.boards);
  const navigate = useNavigate();
  return (
    <div>
      <Button
        size="sm"
        icon={Plus}
        className="mb-2"
        onClick={(event) =>
          openBoardPicker(event.currentTarget, [conceptId], {
            onAdded: (boardId) => navigate(routes.board(boardId, conceptId)),
          })
        }
      >
        Add to board
      </Button>
      {nodes.length === 0 ? (
        <EmptyState
          title="Not on any board"
          description="A concept does not need a board; add it to one to arrange it visually."
          className="py-6"
        />
      ) : (
        <ul>
          {nodes.map((node) => {
            const board = boards.get(node.boardId);
            if (!board) return null;
            return (
              <li key={node.id}>
                <Link
                  to={routes.board(board.id, conceptId)}
                  className="-mx-1.5 flex h-7 items-center gap-2 rounded-md px-1.5 hover:bg-hover"
                >
                  <Workflow size={14} aria-hidden className="text-fg-muted" />
                  <span className="flex-1 truncate font-medium">{board.name}</span>
                  <span className="text-xs text-fg-faint">
                    {plural(nodesByBoard.get(board.id)?.length ?? 0, 'concept')}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
