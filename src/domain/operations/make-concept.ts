import type { Concept } from '../entities/concept';
import type { Id } from '../entities/common';
import type { RichDocument } from '../entities/document';
import { documentToPlainText } from '../document/plain-text';
import { documentIdFor } from '../ids';
import { noteToBlocks } from '../notes';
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
}

/**
 * “Make it a concept”, for all places that offer it. It always makes a new one, also when another one has the same name, and changes records only. Whoever calls it does
 * the rest in the same step, so that one Ctrl+Z takes all of it back: puts `link` where the text was, takes the note away there, and stores `document`.
 */
export type MakeConcept = (tx: Tx, from: MakeConceptFrom) => MadeConcept;

export const makeConcept: MakeConcept = (tx, { text, note, pageOf }) => {
  const topicIds = tx.get('concepts', pageOf)?.topicIds ?? [];
  const concept = createConcept(tx, { title: text, topicIds });
  const link = `/concepts/${concept.id}`;
  if (!note.trim()) return { concept, link, document: null };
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
  return { concept: tx.get('concepts', concept.id) ?? concept, link, document };
};
