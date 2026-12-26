import { EyeOff, Plus } from 'lucide-react';
import { selectQuestionsByConcept, useEntities } from '@/data';
import { confidenceLabel, type Concept, type Question } from '@/domain';
import { PeekLink, setPeekList, usePeek } from '@/navigation';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { openNewQuestionFor } from './new-question';

const NONE: readonly Question[] = [];

export function RelatedQuestions({ concept }: { concept: Concept }) {
  const questions = useEntities(selectQuestionsByConcept).get(concept.id) ?? NONE;
  const { open } = usePeek();
  const sorted = questions.toSorted((a, b) => (a.confidence ?? 0) - (b.confidence ?? 0));
  return (
    <div>
      <Button
        size="sm"
        icon={Plus}
        className="mb-2"
        onClick={(event) =>
          openNewQuestionFor(concept.id, event.currentTarget, (id) =>
            open({ type: 'question', id }),
          )
        }
      >
        Add question
      </Button>
      {questions.length === 0 ? (
        <EmptyState
          title="No questions yet"
          description="Add what an interviewer could ask about this concept."
          className="py-6"
        />
      ) : (
        <ul>
          {sorted.map((question) => (
            <li
              key={question.id}
              className="-mx-1.5 flex min-h-7 items-start gap-2.5 rounded-md px-1.5 py-1 hover:bg-hover"
            >
              <span className="mt-1">
                <LevelMeter
                  level={question.confidence}
                  label={confidenceLabel(question.confidence)}
                />
              </span>
              <PeekLink
                item={{ type: 'question', id: question.id }}
                onClick={() =>
                  setPeekList(
                    'question',
                    sorted.map(({ id }) => id),
                  )
                }
                className="flex-1 whitespace-pre-line"
              >
                {question.title}
              </PeekLink>
              {!question.answerDocumentId && (
                <EyeOff size={13} aria-label="No answer yet" className="mt-1 text-fg-faint" />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
