import { readAllContent, useEntities } from '@/data';
import {
  containsWords,
  matchScore,
  normalizeText,
  queryWords,
  referencedDrawingIds,
  type Id,
} from '@/domain';
import { json } from './read-tools';
import type { SearchType, ToolContent } from './tools';

interface Item {
  type: SearchType;
  id: Id;
  title: string;
  description?: string;
  documentId?: Id | null;
  archived?: boolean;
}

function allItems(): Item[] {
  const { concepts, questions, topics, boards } = useEntities.getState();
  return [
    ...[...concepts.values()].map(({ id, title, description, documentId, archivedAt }) => ({
      type: 'concept' as const,
      id,
      title,
      description,
      documentId,
      archived: archivedAt !== null,
    })),
    ...[...questions.values()].map(({ id, title, note, answerDocumentId, archivedAt }) => ({
      type: 'question' as const,
      id,
      title,
      description: note,
      documentId: answerDocumentId,
      archived: archivedAt !== null,
    })),
    ...[...topics.values()].map(({ id, name, description }) => ({
      type: 'topic' as const,
      id,
      title: name,
      description,
    })),
    ...[...boards.values()].map(({ id, name, description }) => ({
      type: 'board' as const,
      id,
      title: name,
      description,
    })),
  ];
}

/** The text of every document, including the text in its drawings. */
async function documentTexts(): Promise<Map<Id, string>> {
  const [documents, drawings] = await Promise.all([
    readAllContent('documents'),
    readAllContent('drawings'),
  ]);
  const drawn = new Map(drawings.map(({ id, content }) => [id, content.plainText]));
  return new Map(
    documents.map(({ id, plainText, blocks }) => [
      id,
      [plainText, ...referencedDrawingIds(blocks).map((drawing) => drawn.get(drawing) ?? '')].join(
        '\n',
      ),
    ]),
  );
}

export async function search(args: {
  query: string;
  types?: SearchType[];
  limit?: number;
}): Promise<ToolContent[]> {
  const { query, types, limit = 20 } = args;
  const words = queryWords(query);
  const texts = await documentTexts();
  const matches = allItems()
    .filter(({ type }) => !types?.length || types.includes(type))
    .flatMap((item) => {
      const content = texts.get(item.documentId ?? '') ?? '';
      const title = matchScore(query, item.title);
      const everything = `${item.title}\n${item.description ?? ''}\n${content}`;
      if (title === 0 && !containsWords(everything, words)) return [];
      return [{ item, title, excerpt: excerptOf(content, words) }];
    })
    // A hit in the title says more than one in the text.
    .toSorted((a, b) => b.title - a.title || a.item.title.localeCompare(b.item.title));
  return [
    json({
      total: matches.length,
      results: matches.slice(0, limit).map(({ item, excerpt }) => ({
        type: item.type,
        id: item.id,
        title: item.title,
        description: item.description || undefined,
        excerpt,
        archived: item.archived || undefined,
      })),
    }),
  ];
}

const AROUND = 120;

/** The part of a text around the first word that was searched for. */
function excerptOf(content: string, words: readonly string[]): string | undefined {
  // Line by line, because normalizing changes the length of a text.
  for (const line of content.split('\n')) {
    const normalized = normalizeText(line);
    const found = words.map((word) => normalized.indexOf(word)).find((index) => index >= 0);
    if (found === undefined) continue;
    const start = Math.max(0, found - AROUND);
    const end = found + 2 * AROUND;
    return `${start > 0 ? '…' : ''}${line.slice(start, end).trim()}${end < line.length ? '…' : ''}`;
  }
  return undefined;
}
