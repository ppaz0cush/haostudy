import { createNewQuestion, transact, useEntities } from '@/data';
import { onOneLine, topicsOfConcepts, type Id } from '@/domain';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

interface NewQuestionOptions {
  topicIds?: readonly Id[];
  conceptIds?: readonly Id[];
  /** The page in Questions that it is put on. */
  subpageId?: Id | undefined;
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
  subpageId,
  anchor = { x: window.innerWidth / 2 - 240, y: window.innerHeight * 0.16 },
  placeholder,
  open,
}: NewQuestionOptions): void {
  const subpage = subpageId ? useEntities.getState().subpages.get(subpageId) : undefined;
  const hint = subpage
    ? `New interview question for ${onOneLine(subpage.name)}`
    : 'New interview question';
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
          createNewQuestion(tx, {
            title,
            conceptIds: about,
            subpageIds: subpage && tx.get('subpages', subpage.id) ? [subpage.id] : [],
            topicIds: [...new Set([...topicIds, ...topicsOfConcepts(tx, about)])].filter((id) =>
              topics.has(id),
            ),
          }),
        );
        close();
        open(question.id);
      }}
    >
      <LineInput name="title" aria-label="Question" autoFocus placeholder={placeholder ?? hint} />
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
