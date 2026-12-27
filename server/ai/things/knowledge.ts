import type { Id } from '@/domain';
import { getConcept } from '../../concepts/concepts';
import { getConnection, listConnections } from '../../connections/connections';
import { getKind } from '../../connections/kinds';
import type { ConnectionAnswer } from '../../connections/schema';
import { findMentions } from '../../mentions/mentions';
import { PATHS } from '../addresses';
import { fieldsOf, namesOf, paragraphs, type Reader } from './thing';

export const mentionsOf = async (db: D1Database, of: Id) => {
  const { items, total } = await findMentions(db, { of, limit: 50, offset: 0 });
  return { items, total, rest: 'list_records with `kind` mentions and `of`' };
};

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

export const readConcept: Reader = async ({ DB: db }, id) => {
  const [concept, mentionedBy] = await Promise.all([
    getConcept(db, id, ['document', 'connections', 'boards', 'questions', 'topics']),
    mentionsOf(db, id),
  ]);
  const { document, connections = [], boards = [], questions = [], ...rest } = concept;
  const { title, topicIds: _, subpageIds, ...fields } = fieldsOf(rest);
  return {
    title,
    text: paragraphs(fields.description, document?.markdown),
    path: PATHS.concept(id),
    fields: { ...fields, subpages: await namesOf(db, 'subpages', subpageIds) },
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
      mentionedBy,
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
    fields: fieldsOf(connection),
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
    fields: fieldsOf(kind),
    lists: {
      connections: {
        items: items.map(({ id: connectionId, reads }) => ({ id: connectionId, reads })),
        total,
        rest: 'list_records with `kind` connections and `kindIds`',
      },
    },
  };
};
