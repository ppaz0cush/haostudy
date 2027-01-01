import {
  connectionPhrase,
  valueOf,
  type Concept,
  type FieldValue,
  type Id,
  type Topic,
} from '@/domain';
import type { WorkspaceSnapshot } from '@/contract';
import { createNames } from './file-names.ts';
import type { Item, Page } from './page.ts';

export const INDEX_PATH = 'index';

/** A page for every concept, for texts that belong to none, and a first one with lists of all. `about` says there what this is. */
export function buildPages(snapshot: WorkspaceSnapshot, about: string): Map<string, Page> {
  const { collections, documents } = snapshot;
  const { concepts, fields, relationships } = collections;
  const byId = <T extends { id: Id }>(list: readonly T[]) => new Map(list.map((it) => [it.id, it]));
  const topics = byId(collections.topics);
  const choices = byId(collections.choices);
  const conceptOf = byId(concepts);
  const textOf = byId(documents);
  const kinds = byId(collections.relationshipTypes);
  const blocksOf = (id: Id | null) => textOf.get(id ?? '')?.blocks ?? [];

  const write = (value: FieldValue): string =>
    typeof value === 'object'
      ? value.map((id) => choices.get(id)?.name ?? '').join(', ')
      : String(value);
  const linesOf = (id: Id): Item[] =>
    relationships.flatMap((line) => {
      const isOutgoing = line.sourceId === id;
      const other = conceptOf.get(isOutgoing ? line.targetId : line.sourceId);
      if ((!isOutgoing && line.targetId !== id) || !other) return [];
      const phrase = connectionPhrase(line, kinds.get(line.typeId), isOutgoing);
      const named = [phrase, titleOf(other)].filter(Boolean).join(': ');
      const text = [named, line.note].filter(Boolean).join('. ');
      return [{ text, url: addressOfConcept(other.id) }];
    });

  const pages = new Map<string, Page>();
  const nameOfConcept = createNames();
  for (const concept of concepts) {
    const facts: [name: string, text: string | undefined | null][] = [
      ['Other names', concept.otherNames.join(', ')],
      ['Type', choices.get(concept.typeId ?? '')?.name],
      ['Topics', concept.topicIds.map((id) => pathOf(id, topics)).join(', ')],
      ['Status', concept.status],
      ['Priority', concept.priority],
      ...fields.map((field): [string, string] => {
        const value = valueOf(concept, field, choices);
        return [field.name, value === undefined ? '' : write(value)];
      }),
      ['Last result', concept.lastResult],
      ['Practiced', concept.practicedAt && dayOf(concept.practicedAt)],
      ['Created', dayOf(concept.createdAt)],
      ['Changed', dayOf(concept.updatedAt)],
    ];
    pages.set(addressOfConcept(concept.id), {
      path: `concepts/${nameOfConcept(concept.title)}`,
      title: concept.title,
      facts: facts.flatMap(([name, text]) => (text ? [{ name, items: [{ text }] }] : [])),
      text: concept.missed && `Missed: ${concept.missed}`,
      blocks: blocksOf(concept.documentId),
      lists: [{ title: 'Lines', text: '', items: linesOf(concept.id) }],
    });
  }

  const owned = new Set(concepts.map(({ documentId }) => documentId));
  const ownerless = documents.filter(({ id }) => !owned.has(id));
  const nameOfDocument = createNames();
  for (const { id, blocks, plainText } of ownerless) {
    const title = plainText.trim().split('\n')[0]!.slice(0, 60) || 'Empty text';
    pages.set(addressOfDocument(id), {
      path: `documents/${nameOfDocument(title)}`,
      title,
      facts: [],
      text: '',
      blocks,
      lists: [],
    });
  }

  const listOf = (title: string, isIn: (concept: Concept) => boolean) => ({
    title,
    text: '',
    items: concepts
      .filter(isIn)
      .map((concept): Item => ({ text: titleOf(concept), url: addressOfConcept(concept.id) }))
      .toSorted((a, b) => a.text.localeCompare(b.text, 'en')),
  });
  pages.set('/', {
    path: INDEX_PATH,
    title: 'HaoStudy',
    facts: [],
    text: about,
    blocks: [],
    lists: [
      ...[...topics.keys()]
        .map((id) => listOf(pathOf(id, topics), ({ topicIds }) => topicIds.includes(id)))
        .toSorted((a, b) => a.title.localeCompare(b.title, 'en')),
      listOf('Without a topic', ({ topicIds }) => !topicIds.some((id) => topics.has(id))),
      {
        title: 'Texts that belong to nothing any more',
        text: '',
        items: ownerless.map(({ id }) => {
          const url = addressOfDocument(id);
          return { text: pages.get(url)!.title, url };
        }),
      },
    ],
  });
  return pages;
}

const addressOfConcept = (id: Id) => `/concepts/${id}`;
/** The app has no page for these. */
const addressOfDocument = (id: Id) => `/documents/${id}`;

const titleOf = ({ title }: Concept): string => title.trim() || 'Untitled';
const dayOf = (at: string): string => at.slice(0, 'YYYY-MM-DD'.length);

/** With what it is in, as in "Java / Concurrency". Two computers can have put two topics into each other. */
function pathOf(id: Id, topics: ReadonlyMap<Id, Topic>): string {
  const names: string[] = [];
  const seen = new Set<Id>();
  for (let topic = topics.get(id); topic && !seen.has(topic.id);) {
    seen.add(topic.id);
    names.unshift(topic.name);
    topic = topics.get(topic.parentId ?? '');
  }
  return names.join(' / ');
}
