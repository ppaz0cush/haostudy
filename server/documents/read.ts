import {
  blocksToMarkdown,
  documentIdFor,
  documentToPlainText,
  fitsMarkdown,
  type DocBlock,
  type Id,
  type TextCollection,
} from '@/domain';
import { ApiError } from '../http/errors';
import { read } from '../shared/read';
import { NAMES, notFound } from '../shared/references';
import type { Found } from '../shared/selection';
import { partsOf } from './parts';
import type { DocumentAnswer, Format } from './schema';
import { targetOf } from './target';

type Records = { documents: readonly Found<'documents'>[] } & {
  [K in TextCollection]?: readonly Found<K>[];
};

interface Owner {
  table: TextCollection;
  id: Id;
  /** For an attempt, that of its question, and for a result, that of its concept. */
  title: string;
}

export interface Text {
  documentId: Id;
  document: Found<'documents'> | undefined;
  blocks: DocBlock[];
  owner: Owner | null;
}

/** Brings together a text and whose it is. One of the two can be missing, but not both. */
export function textOf(
  id: Id,
  {
    documents,
    concepts = [],
    questions = [],
    attempts = [],
    templates = [],
    practiceResults = [],
  }: Records,
): Text {
  const concept = concepts[0]?.value;
  const question = questions[0]?.value;
  const attempt = attempts[0]?.value;
  const template = templates[0]?.value;
  const result = practiceResults[0]?.value;
  // An attempt comes with its question, and a result with its concept, whose texts are others.
  const owning = result ?? concept ?? attempt ?? template;
  const named = (owning ? owning.documentId : question?.answerDocumentId) ?? undefined;
  const document = documents.find((found) => found.id === named) ?? documents[0];
  if (!document && !owning && !question) throw notFound('documents', id);
  let owner: Owner | null = null;
  if (result) owner = { table: 'practiceResults', id: result.id, title: concept?.title ?? '' };
  else if (concept) owner = { table: 'concepts', id: concept.id, title: concept.title };
  else if (attempt) owner = { table: 'attempts', id: attempt.id, title: question?.title ?? '' };
  else if (question) owner = { table: 'questions', id: question.id, title: question.title };
  else if (template) owner = { table: 'templates', id: template.id, title: template.name };
  return {
    documentId: document?.id ?? named ?? documentIdFor(id),
    document,
    blocks: document ? (JSON.parse(document.value.blocks) as DocBlock[]) : [],
    owner,
  };
}

export async function findText(db: D1Database, id: Id): Promise<Text> {
  const { documentIds: _, ...selections } = targetOf(id);
  return textOf(id, await read(db, selections));
}

function inFormat(blocks: DocBlock[], format: Format): Partial<DocumentAnswer> {
  if (format === 'parts') return { parts: partsOf(blocks) };
  if (format === 'blocks') return { blocks };
  if (format === 'text') return { text: documentToPlainText(blocks) };
  return { markdown: blocksToMarkdown(blocks), isComplete: fitsMarkdown(blocks) };
}

/** Null when nobody has written anything yet. */
export function toDocument(
  { document, blocks, owner }: Text,
  format: Format = 'markdown',
): DocumentAnswer | null {
  if (!document) return null;
  const { createdAt, updatedAt } = document.value;
  return {
    id: document.id,
    version: document.version,
    owner: owner && { type: NAMES[owner.table], id: owner.id, title: owner.title },
    ...inFormat(blocks, format),
    createdAt,
    updatedAt,
  };
}

export async function readDocument(
  db: D1Database,
  id: Id,
  format: Format,
): Promise<DocumentAnswer> {
  const text = await findText(db, id);
  const document = toDocument(text, format);
  if (!document) {
    throw new ApiError(
      'not_found',
      text.owner?.table === 'attempts' || text.owner?.table === 'practiceResults'
        ? 'The user has written nothing in this attempt'
        : `"${text.owner?.title}" has no text yet. POST /documents/${id}/blocks writes the first`,
    );
  }
  return document;
}
