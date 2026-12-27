import { Plus, Workflow } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { selectConceptsByTopic, selectNodesByBoard, useEntities } from '@/data';
import type { Board, Topic } from '@/domain';
import { boardActions, BoardWorkspace, openNewBoard } from '@/features/boards';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { topicBoards } from './topic-boards';

const BOARD_PARAM = 'board';

/** The topic's boards, one at a time. */
export default function TopicGraph({ topic }: { topic: Topic }) {
  const [params, setParams] = useSearchParams();
  const allBoards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const concepts = useEntities(selectConceptsByTopic).get(topic.id) ?? [];
  const boards = topicBoards(topic.id, allBoards.values(), nodesByBoard);
  const current = boards.find((board) => board.id === params.get(BOARD_PARAM)) ?? boards[0];
  const show = (board: Board) =>
    setParams(
      (query) => {
        query.set(BOARD_PARAM, board.id);
        return query;
      },
      { replace: true },
    );

  if (!current) {
    return (
      <EmptyState
        icon={Workflow}
        title={`No board for ${topic.name} yet`}
        description="A board shows how its concepts are connected, arranged the way you think about them."
        action={
          <span className="flex gap-2">
            {concepts.length > 1 && (
              <Button
                variant="primary"
                onClick={() =>
                  show(boardActions.createFromConcepts(topic.name, [topic.id], concepts))
                }
              >
                Create one with its {plural(concepts.length, 'concept')}
              </Button>
            )}
            <Button
              onClick={(event) => openNewBoard(event.currentTarget, show, { topicIds: [topic.id] })}
            >
              Empty board
            </Button>
          </span>
        }
        className="flex-1"
      />
    );
  }
  return (
    <BoardWorkspace
      key={current.id}
      board={current}
      heading={
        <div className="flex min-w-0 items-center gap-0.5">
          <div role="tablist" aria-label="Boards" className="flex min-w-0 gap-0.5 overflow-x-auto">
            {boards.map((board) => (
              <button
                key={board.id}
                type="button"
                role="tab"
                aria-selected={board.id === current.id}
                onClick={() => show(board)}
                className={cn(
                  'h-7 rounded-md px-2 font-medium whitespace-nowrap text-fg-muted hover:bg-hover hover:text-fg',
                  board.id === current.id && 'bg-active text-fg',
                )}
              >
                {board.name}
              </button>
            ))}
          </div>
          <IconButton
            icon={Plus}
            size="sm"
            label={`New board for ${topic.name}`}
            onClick={(event) => openNewBoard(event.currentTarget, show, { topicIds: [topic.id] })}
          />
        </div>
      }
    />
  );
}
