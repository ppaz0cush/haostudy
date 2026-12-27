import type { Id } from '@/domain';
import { getConcept } from '../../concepts/concepts';
import { getConnection, listConnections } from '../../connections/connections';
import { getKind } from '../../connections/kinds';
import type { ConnectionAnswer } from '../../connections/schema';
import { PATHS } from '../addresses';
import { namesOf, paragraphs, textVersionOf, type Reader } from './thing';

/** As one of its two concepts sees it. */
const seenFrom = (conceptId: Id, connection: ConnectionAnswer) => {
  const { id, reads, source, target, directed, kindId, label } = connection;
  const isSource = source.id === conceptId;
  const other = isSource ? target : source;
  return {
    reads,
    direction: directed ? (isSource ? 'outgoing' : 'incoming') : 'both',
    concept: {
      id: other.id,
      title: other.title,
      ...(other.archivedAt && { archivedAt: other.archivedAt }),
    },
    id,
    kindId,
    ...(label && { label }),
  };
};

/** What mentions it is left to `list_records`: that looks through all texts, and an AI may read everything one after the other. */
export const readConcept: Reader = async ({ DB: db }, id) => {
  const parts = ['document', 'connections', 'boards', 'questions', 'topics'] as const;
  const concept = await getConcept(db, id, [...parts]);
  const { document, connections = [], boards = [], questions = [], ...rest } = concept;
  const { title, topicIds: _, subpageIds, ...fields } = rest;
  return {
    title,
    text: paragraphs(fields.description, document?.markdown),
    path: PATHS.concept(id),
    fields: {
      ...fields,
      ...textVersionOf(document),
      subpages: await namesOf(db, 'subpages', subpageIds),
    },
    lists: {
      connections: {
        items: connections.map((connection) => seenFrom(id, connection)),
        rest: 'list_records with `kind` connections and `conceptIds`',
      },
      questions: {
        items: questions.map((question) => ({
          id: question.id,
          title: question.title,
          confidence: question.confidence,
        })),
        rest: 'list_records with `kind` questions and `conceptIds`',
      },
      boards: { items: boards, rest: 'list_records with `kind` boards and `conceptIds`' },
    },
  };
};

export const readConnection: Reader = async ({ DB: db }, id) => {
  const connection = await getConnection(db, id);
  return {
    title: connection.reads,
    text: connection.reads,
    // It has no page. Both of its concepts show it.
    path: PATHS.concept(connection.source.id),
    fields: { ...connection },
  };
};

export const readKind: Reader = async ({ DB: db }, id) => {
  const [kind, { items, total }] = await Promise.all([
    getKind(db, id),
    listConnections(db, { kindIds: [id], limit: 50, offset: 0 }),
  ]);
  const { name, inverseName, directed } = kind;
  return {
    title: name,
    text: directed
      ? `A connection of this kind reads "A ${name} B", and from the other side "B ${inverseName} A".`
      : `A connection of this kind reads "A ${name} B", which says the same from both sides.`,
    path: PATHS.kind(id),
    fields: { ...kind },
    lists: {
      connections: {
        items: items.map(({ id: connectionId, reads }) => ({ id: connectionId, reads })),
        total,
        rest: 'list_records with `kind` connections and `kindIds`',
      },
    },
  };
};
