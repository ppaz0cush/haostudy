import { Workflow } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router';
import { useEntities } from '@/data';
import { TrashLink } from '@/features/history';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';
import { BoardWorkspace } from './BoardWorkspace';

export function BoardPage() {
  const { boardId = '' } = useParams();
  const [params] = useSearchParams();
  const board = useEntities((state) => state.boards.get(boardId));
  useDocumentTitle(board?.name);
  if (!board) {
    return (
      <EmptyState
        icon={Workflow}
        title="This board no longer exists"
        description="Its concepts are still available in Knowledge."
        action={<TrashLink />}
        className="flex-1"
      />
    );
  }
  return <BoardWorkspace key={board.id} board={board} focusConceptId={params.get('focus')} />;
}
