import { GraduationCap } from 'lucide-react';
import { useNavigate } from 'react-router';
import { usePracticeSession } from '@/features/questions';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { PracticeQuestion } from './PracticeQuestion';
import { PracticeSummary } from './PracticeSummary';

/** Goes through the questions of the current session one by one. */
export function PracticePage() {
  const navigate = useNavigate();
  const session = usePracticeSession((state) => state.session);
  useDocumentTitle(session ? `Practice: ${session.title}` : 'Practice');

  if (!session) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No practice session is running"
        action={
          <Button variant="primary" onClick={() => void navigate(routes.revision)}>
            Choose questions
          </Button>
        }
        className="flex-1"
      />
    );
  }
  const questionId = session.questionIds[session.index];
  return questionId ? (
    <PracticeQuestion
      // Another tab can start another session.
      key={`${session.startedAt} ${session.index}`}
      session={session}
      questionId={questionId}
    />
  ) : (
    <PracticeSummary session={session} />
  );
}
