import { MessageCircleQuestion } from 'lucide-react';
import { createNewConcept, transact, useConcept, useEntities } from '@/data';
import {
  ASKS_ABOUT_ID,
  conceptOfLink,
  createRelationship,
  QUESTION_TYPE_ID,
  type Id,
} from '@/domain';
import { definePageBlock, type PageBlockProps } from '@/features/documents';
import { PeekLink, routes } from '@/navigation';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { askForName } from './ask-for-name';

interface QuestionProps {
  /** The address of the question, so whoever looks for links in a text finds it. */
  href: string;
  [other: string]: string;
}

/** A question in the text of a page: a concept of its own, which asks about the one whose page it is. */
export const questionBlock = definePageBlock<QuestionProps>({
  id: 'question',
  label: 'Question',
  icon: MessageCircleQuestion,
  aliases: ['ask', 'interview', 'practice', 'flashcard', 'quiz'],
  spaces: ['tech'],
  props: { href: '' },
  async begin(pageOf) {
    if (!pageOf) return null;
    const title = await askForName(cursorAnchor(), 'Question');
    return title ? { href: routes.concept(createQuestionAbout(pageOf, title)) } : null;
  },
  Content: QuestionBlock,
  inWords: ({ href }) =>
    useEntities.getState().concepts.get(conceptOfLink(href) ?? '')?.title ?? 'Question',
});

const createQuestionAbout = (pageOf: Id, title: string): Id =>
  transact({ label: 'Create question' }, (tx) => {
    const topicIds = tx.get('concepts', pageOf)?.topicIds ?? [];
    const { id } = createNewConcept(tx, { title, topicIds, typeId: QUESTION_TYPE_ID });
    createRelationship(tx, { sourceId: id, targetId: pageOf, typeId: ASKS_ABOUT_ID });
    return id;
  });

/** Where he writes at the moment. */
function cursorAnchor(): PopupAnchor {
  const node = document.getSelection()?.focusNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return element ?? { x: window.innerWidth / 2 - 160, y: window.innerHeight * 0.2 };
}

function QuestionBlock({ props: { href } }: PageBlockProps<QuestionProps>) {
  const id = conceptOfLink(href);
  const question = useConcept(id);
  return (
    <div className="my-0.5 flex items-start gap-2 rounded-md border border-line px-3 py-2">
      <MessageCircleQuestion size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-faint" />
      {question ? (
        <PeekLink
          item={{ type: 'concept', id: question.id }}
          // Not like a link in the text.
          className="min-w-0 flex-1 whitespace-pre-line text-fg! no-underline! hover:underline!"
        >
          {question.title}
        </PeekLink>
      ) : (
        <span className="text-fg-faint">This question was deleted</span>
      )}
    </div>
  );
}
