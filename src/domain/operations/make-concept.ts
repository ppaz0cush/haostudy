import type { Concept } from '../entities/concept';
import type { Id } from '../entities/common';
import type { RichDocument } from '../entities/document';
import { documentToPlainText } from '../document/plain-text';
import { documentIdFor } from '../ids';
import { noteToBlocks } from '../notes';
import { conceptCalled } from '../queries/concept-names';
import type { Tx } from '../transaction';
import { createConcept } from './concepts';

/** What is only text until now: a node of a drawing, or words on a page. */
export interface MakeConceptFrom {
  /** With all of its lines, it becomes the name. */
  text: string;
  /** The note that it has, as it is stored. It becomes the first text of the new page. Empty when there is none. */
  note: string;
  /** The concept on whose page it is. The new one gets its topics. */
  pageOf: Id;
}

export interface MadeConcept {
  concept: Concept;
  /** What the node or the words have to point to from now on. */
  link: string;
  /** The new page, which has to be stored in the same step. Null when there was no note: the page is empty then. */
  document: RichDocument | null;
  /** False: there is one with this name already, and this is it. The note has to stay where it is then, because it is nowhere else. */
  isNew: boolean;
}

/**
 * Makes a concept of what is only text until now, or gives the one that is called like that already. It changes records only. Whoever calls it does the rest in the same step, so that one Ctrl+Z takes
 * all of it back: puts `link` where the text was, and for a new one takes the note away there and stores `document`.
 */
export type MakeConcept = (tx: Tx, from: MakeConceptFrom) => MadeConcept;

const linkTo = ({ id }: Concept) => `/concepts/${id}`;

export const makeConcept: MakeConcept = (tx, { text, note, pageOf }) => {
  const existing = conceptCalled(tx.list('concepts'), text);
  if (existing) return { concept: existing, link: linkTo(existing), document: null, isNew: false };
  const topicIds = tx.get('concepts', pageOf)?.topicIds ?? [];
  const concept = createConcept(tx, { title: text, topicIds });
  const link = linkTo(concept);
  if (!note.trim()) return { concept, link, document: null, isNew: true };
  const { createdAt, updatedAt } = concept;
  const blocks = noteToBlocks(note);
  const document: RichDocument = {
    id: documentIdFor(concept.id),
    format: 'blocks',
    formatVersion: 1,
    blocks,
    plainText: documentToPlainText(blocks),
    createdAt,
    updatedAt,
  };
  tx.update('concepts', concept.id, { documentId: document.id });
  return {
    concept: tx.get('concepts', concept.id) ?? concept,
    link,
    document,
    isNew: true,
  };
};
