import { EyeOff, Plus } from 'lucide-react';
import { selectQuestionsByConcept, transact, useEntities } from '@/data';
import { confidenceLabel, createQuestion, type Concept, type Question } from '@/domain';
import { PeekLink, setPeekList, usePeek } from '@/navigation';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { Input } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';

const NONE: readonly Question[] = [];

/** Asks for the wording and links the new question to the concept and its topics. */
export function openNewQuestionFor(
  concept: Concept,
  anchor: PopupAnchor,
  open: (questionId: string) => void,
): void {
  openPopover(anchor, (close) => (
    <form
      className="w-96 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const title = String(new FormData(event.currentTarget).get('title')).trim();
        if (!title) return;
        const question = transact({ label: 'Add question' }, (tx) =>
          createQuestion(tx, { title, conceptIds: [concept.id], topicIds: concept.topicIds }),
        );
        close();
        open(question.id);
      }}
    >
      <Input
        name="title"
        aria-label="Question"
        autoFocus
        placeholder={`Interview question about ${concept.title}`}
      />
    </form>
  ));
}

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
          openNewQuestionFor(concept, event.currentTarget, (id) => open({ type: 'question', id }))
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
                className="flex-1"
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
