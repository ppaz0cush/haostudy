import { transact, useEntities } from '@/data';
import { createQuestion, topicsOfConcepts, type Id } from '@/domain';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

interface NewQuestionOptions {
  topicIds?: readonly Id[];
  conceptIds?: readonly Id[];
  /** Where to ask for the wording. Defaults to the top of the window. */
  anchor?: PopupAnchor;
  placeholder?: string;
  /** Shows the created question. */
  open: (id: Id) => void;
}

/**
 * Quick capture of an interview question: wording, Enter, done. It is part of the knowledge
 * feature because questions are created from concepts and boards as well. It gets the topics of its concepts, too.
 */
export function openNewQuestion({
  topicIds = [],
  conceptIds = [],
  anchor = { x: window.innerWidth / 2 - 240, y: window.innerHeight * 0.16 },
  placeholder = 'New interview question',
  open,
}: NewQuestionOptions): void {
  openPopover(anchor, (close) => (
    <form
      className="w-120 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const title = textIn(event.currentTarget, 'title');
        if (!title) return;
        // The filter of a table can name what was deleted in the meantime.
        const { topics, concepts } = useEntities.getState();
        const about = conceptIds.filter((id) => concepts.has(id));
        const question = transact({ label: 'Add question' }, (tx) =>
          createQuestion(tx, {
            title,
            conceptIds: about,
            topicIds: [...new Set([...topicIds, ...topicsOfConcepts(tx, about)])].filter((id) =>
              topics.has(id),
            ),
          }),
        );
        close();
        open(question.id);
      }}
    >
      <LineInput name="title" aria-label="Question" autoFocus placeholder={placeholder} />
    </form>
  ));
}

/** Adds a question about a concept. */
export function openNewQuestionFor(
  conceptId: Id,
  anchor: PopupAnchor,
  open: (questionId: Id) => void,
): void {
  const concept = useEntities.getState().concepts.get(conceptId);
  if (!concept) return;
  openNewQuestion({
    anchor,
    open,
    conceptIds: [conceptId],
    placeholder: `Interview question about ${concept.title}`,
  });
}
