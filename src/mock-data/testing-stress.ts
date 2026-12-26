import type { Concept, RichDocument } from '@/domain';
import { generateMockWorkspace, type MockWorkspace } from './generate';

/** Ids of what is copied. Topics, kinds of connection, saved views, templates and files are shared by all copies. */
const COPIED_IDS = /\b(?:cpt|qst|doc|rel|brd|nod|rev|ref)_[\w-]+/g;
const COPIES = 5;
/** So many copies of the largest board, next to each other. */
const BOARD_COPIES = 3;
const LARGEST_BOARD = 'brd_interview-big-picture';
const LONG_DOCUMENT_BLOCKS = 1500;

/**
 * What many years of use could lead to, for measuring: about 2,700 concepts that all have a document, 5,000 questions,
 * 12,000 connections, a board with 300 nodes (`brd_stress`) and a very long document (`cpt_stress`). It contains the
 * demo content with its usual ids.
 */
export function generateStressWorkspace(): MockWorkspace {
  const original = generateMockWorkspace();
  const ofTemplates = original.collections.templates.map(({ documentId }) => documentId);
  const text = JSON.stringify({
    ...original,
    documents: original.documents.filter(({ id }) => !ofTemplates.includes(id)),
    attachments: [],
  });
  const copies = Array.from({ length: COPIES }, (_, copy) => {
    if (copy === 0) return original;
    const { collections, ...rest } = JSON.parse(
      text.replace(COPIED_IDS, (id) => `${id}-copy${copy}`),
    ) as MockWorkspace;
    const named = <T extends { title: string }>(records: T[]) =>
      records.map((record) => ({ ...record, title: `${record.title} (${copy + 1})` }));
    return {
      ...rest,
      collections: {
        ...collections,
        concepts: named(collections.concepts),
        questions: named(collections.questions),
      },
    };
  });
  const all = <K extends keyof MockWorkspace['collections']>(name: K) =>
    copies.flatMap((copy) => copy.collections[name] as MockWorkspace['collections'][K][number][]);

  const documents = copies.flatMap((copy) => copy.documents);
  const written = documents.length;
  const concepts = all('concepts').map((concept, index): Concept => {
    if (concept.documentId) return concept;
    const id = `doc_${concept.id.slice(4)}`;
    documents.push(renamed(documents[index % written]!, id));
    return { ...concept, documentId: id };
  });
  documents.push(longDocument(documents));
  concepts.push({
    ...concepts[0]!,
    id: 'cpt_stress',
    title: 'Everything',
    documentId: 'doc_stress',
  });

  const boards = all('boards');
  const largest = boards.find(({ id }) => id === LARGEST_BOARD)!;
  const nodes = all('boardNodes');
  const width = Math.max(...nodes.filter((n) => n.boardId === LARGEST_BOARD).map((n) => n.x)) + 400;
  const together = copies.slice(0, BOARD_COPIES).flatMap((copy, index) =>
    copy.collections.boardNodes
      .filter(({ boardId }) => boardId.startsWith(LARGEST_BOARD))
      .map((node) => ({
        ...node,
        id: `nod_stress--${node.conceptId}`,
        boardId: 'brd_stress',
        x: node.x + index * width,
      })),
  );
  return {
    collections: {
      ...original.collections,
      concepts,
      questions: all('questions'),
      questionReviews: all('questionReviews'),
      relationships: all('relationships'),
      boards: [...boards, { ...largest, id: 'brd_stress', name: 'Everything at once' }],
      boardNodes: [...nodes, ...together],
    },
    documents,
    drawings: [],
    attachments: original.attachments,
  };
}

/** Blocks have ids that begin with the one of their document. */
const renamed = (document: RichDocument, id: string): RichDocument =>
  JSON.parse(JSON.stringify(document).replaceAll(document.id, id)) as RichDocument;

function longDocument(documents: readonly RichDocument[]): RichDocument {
  const blocks = documents
    .flatMap((document) => document.blocks)
    .slice(0, LONG_DOCUMENT_BLOCKS)
    .map((block, index) => ({ ...block, id: `doc_stress-${index}` }));
  const plainText = documents.map((document) => document.plainText).join('\n');
  return { ...documents[0]!, id: 'doc_stress', blocks, plainText: plainText.slice(0, 200_000) };
}
