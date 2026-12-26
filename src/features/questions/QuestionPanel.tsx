import { FileQuestion } from 'lucide-react';
import { useQuestion } from '@/data';
import type { Id, Question } from '@/domain';
import { MentionedIn } from '@/features/documents';
import { TrashLink } from '@/features/history';
import type { PassageTarget } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { ArchivedBanner } from '@/shared/ui/ArchivedBanner';
import { DetailSection } from '@/shared/ui/DetailPage';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { AnswerSection } from './AnswerSection';
import { questionActions } from './question-actions';
import { QuestionProperties } from './QuestionProperties';
import { RelatedKnowledge } from './RelatedKnowledge';
import { ReviewHistory } from './ReviewHistory';

/** A question in the side panel. */
export function QuestionPanel({
  questionId,
  passage,
}: {
  questionId: Id;
  /** Where to go in its answer, once that is revealed. */
  passage: PassageTarget | null;
}) {
  const question = useQuestion(questionId);
  if (!question) return <MissingQuestion />;
  return (
    <div className="px-5 pb-16">
      <QuestionHeading question={question} />
      <div className="mt-2.5 mb-4">
        <QuestionProperties question={question} />
      </div>
      <AnswerSection key={question.id} question={question} passage={passage} />
      <QuestionSections question={question} />
    </div>
  );
}

/** What belongs to a question besides its answer, for the side panel and the page. */
export function QuestionSections({ question }: { question: Question }) {
  return (
    <>
      <DetailSection title="Related knowledge">
        <RelatedKnowledge question={question} />
      </DetailSection>
      <DetailSection title="Reviews">
        <ReviewHistory questionId={question.id} />
      </DetailSection>
      <MentionedIn id={question.id} />
    </>
  );
}

export function QuestionHeading({ question, large }: { question: Question; large?: boolean }) {
  return (
    <div>
      {question.archivedAt && (
        <ArchivedBanner
          noun="question"
          onRestore={() => questionActions.setArchived([question.id], false)}
        />
      )}
      <InlineEdit
        label="Question"
        value={question.title}
        multiline
        required
        onCommit={(title) => questionActions.update([question.id], { title }, 'Edit question')}
        className={cn('leading-snug font-semibold', large ? 'text-2xl' : 'text-xl')}
      />
    </div>
  );
}

export function MissingQuestion() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="This question no longer exists"
      description="It was deleted, or the link belongs to different data."
      action={<TrashLink />}
    />
  );
}
