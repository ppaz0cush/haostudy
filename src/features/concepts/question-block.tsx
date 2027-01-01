import { MessageCircleQuestion } from 'lucide-react';
import { copyText, useConcept, useEntities } from '@/data';
import {
  createConcept,
  ASKS_ABOUT_ID,
  conceptOfLink,
  createRelationship,
  documentIdFor,
  isEmptyDocument,
  QUESTION_TYPE_ID,
  updateConcepts,
  type Id,
  type Tx,
} from '@/domain';
import { definePageBlock, type PageBlockProps } from '@/features/documents';
import { PeekLink, routes } from '@/navigation';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { askForConcept } from './ask-for-name';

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
    const answer = await askForConcept(cursorAnchor(), 'Question', ({ id }) => id !== pageOf);
    if (!answer) return null;
    return {
      label: 'existing' in answer ? 'Add question' : 'Create question',
      make: (tx) => {
        const id =
          'existing' in answer
            ? askAbout(tx, pageOf, answer.existing.id)
            : createQuestionAbout(tx, pageOf, answer.title);
        return { href: routes.concept(id) };
      },
    };
  },
  async renew({ href }, pageOf) {
    const question = useEntities.getState().concepts.get(conceptOfLink(href) ?? '');
    if (!question) return null;
    const answer = question.documentId ? await copyText(question.documentId) : [];
    return {
      label: 'Create question',
      make: (tx, contents) => {
        const id = createQuestionAbout(tx, pageOf, question.title);
        if (!isEmptyDocument(answer)) {
          const documentId = documentIdFor(id);
          updateConcepts(tx, [id], { documentId });
          contents.addText({ id: documentId, blocks: answer });
        }
        return { href: routes.concept(id) };
      },
    };
  },
  Content: QuestionBlock,
  inWords: ({ href }) =>
    useEntities.getState().concepts.get(conceptOfLink(href) ?? '')?.title ?? 'Question',
});

function createQuestionAbout(tx: Tx, pageOf: Id, title: string): Id {
  const topicIds = tx.get('concepts', pageOf)?.topicIds ?? [];
  const { id } = createConcept(tx, { title, topicIds, typeId: QUESTION_TYPE_ID });
  return askAbout(tx, pageOf, id);
}

/** With the line between the question and the page. */
function askAbout(tx: Tx, pageOf: Id, id: Id): Id {
  createRelationship(tx, { sourceId: id, targetId: pageOf, typeId: ASKS_ABOUT_ID });
  return id;
}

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
