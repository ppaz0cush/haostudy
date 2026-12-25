import { Ellipsis } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useQuestion } from '@/data';
import { BackButton, routes, usePagePassage } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { DetailPage, DetailSection } from '@/shared/ui/DetailPage';
import { openMenu } from '@/shared/ui/overlays';
import { AnswerSection } from './AnswerSection';
import { questionMenu } from './question-actions';
import { MissingQuestion, QuestionHeading } from './QuestionPanel';
import { QuestionProperties } from './QuestionProperties';
import { RelatedKnowledge } from './RelatedKnowledge';
import { ReviewHistory } from './ReviewHistory';

export function QuestionPage() {
  const { questionId = '' } = useParams();
  const question = useQuestion(questionId);
  const navigate = useNavigate();
  const passage = usePagePassage();
  useDocumentTitle(question?.title);

  if (!question) return <MissingQuestion />;
  return (
    <DetailPage
      title="Question"
      back={<BackButton fallback={routes.questions} />}
      actions={
        <IconButton
          icon={Ellipsis}
          label="Question actions"
          onClick={(event) =>
            openMenu(
              event.currentTarget,
              questionMenu([question], {
                anchor: event.currentTarget,
                navigate: (path) => void navigate(path),
              }),
            )
          }
        />
      }
      aside={
        <>
          <QuestionProperties question={question} />
          <DetailSection title="Related knowledge">
            <RelatedKnowledge question={question} />
          </DetailSection>
          <DetailSection title="Reviews">
            <ReviewHistory questionId={question.id} />
          </DetailSection>
        </>
      }
    >
      <QuestionHeading key={question.id} question={question} large />
      <div className="mt-6">
        <AnswerSection key={question.id} question={question} passage={passage} />
      </div>
    </DetailPage>
  );
}
