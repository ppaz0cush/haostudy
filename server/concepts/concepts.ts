import {
  createConcept,
  deleteConcepts,
  updateConcepts,
  type ConceptField,
  type Id,
} from '@/domain';
import { touches } from '../connections/connections';
import { ENDS, toConnection } from '../connections/schema';
import { firstText } from '../documents/new-text';
import { textOf, toDocument } from '../documents/read';
import { targetOf } from '../documents/target';
import { toQuestion } from '../questions/schema';
import { prepareTexts } from '../search/texts';
import {
  asksForWords,
  hasWords,
  linkSql,
  meetsConditions,
  valueSql,
  type SqlFact,
} from '../shared/conditions';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import {
  acceptReferences,
  changeArchived,
  changeDates,
  hasOneOf,
  hasState,
  ORDERS,
} from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences, requireSubpages } from '../shared/references';
import {
  all,
  belongsTo,
  type Condition,
  isOneOf,
  matchesLinks,
  none,
  refersTo,
  select,
  type Selection,
  withIds,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing } from '../shared/working-copy';
import {
  toConcept,
  type ConceptAnswer,
  type ConceptChange,
  type ConceptDetail,
  type ConceptFilter,
  type ConceptPart,
  type NewConcept,
} from './schema';

const IS_ISOLATED: Condition = {
  sql: `NOT EXISTS (SELECT 1 FROM relationships r WHERE r.workspace_id = t.workspace_id AND r.source_id = t.id)
    AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.workspace_id = t.workspace_id AND r.target_id = t.id)`,
  values: [],
};

const HAS_TEXT: Condition = { sql: 't.document_id IS NOT NULL', values: [] };

const FACTS: Record<ConceptField, SqlFact> = {
  topics: linkSql('concepts', 'topicIds'),
  status: valueSql('t.status'),
  priority: valueSql('t.priority'),
  document: { isFilled: HAS_TEXT },
  connections: { isFilled: { sql: `NOT (${IS_ISOLATED.sql})`, values: [] } },
  words: { has: ([text]) => hasWords('concepts', String(text)) },
};

/** The conditions are those of the filters in the app, see `filterConcepts`. */
export async function listConcepts(
  db: D1Database,
  { sort, limit, offset, document, ...filter }: ConceptFilter,
): Promise<Page<ConceptAnswer>> {
  const asksWords = filter.text || asksForWords(filter.advanced);
  const isComplete = !asksWords || (await prepareTexts(db));
  return listPage(db, {
    limit,
    offset,
    table: 'concepts',
    isComplete,
    conditions: [
      ...hasState(filter.archived),
      ...matchesLinks('concepts', 'topicIds', filter.topicIds, filter.topicMatch),
      ...(filter.subpageId ? [refersTo('concepts', 'subpageIds', [filter.subpageId])] : []),
      ...hasOneOf('t.status', filter.status),
      ...hasOneOf('t.priority', filter.priority),
      ...(document === 'any'
        ? []
        : [{ ...HAS_TEXT, sql: `${document === 'with' ? '' : 'NOT '}${HAS_TEXT.sql}` }]),
      ...(filter.isolated ? [IS_ISOLATED] : []),
      ...(filter.text ? [hasWords('concepts', filter.text)] : []),
      ...meetsConditions(filter.advanced, FACTS),
    ],
    order: ORDERS[sort],
    convert: toConcept,
  });
}

const nodesOf = (conceptIds: readonly Id[]): Selection<'boardNodes'> =>
  select('boardNodes', belongsTo(conceptIds, 'board_nodes_by_concept'));

/** One question to the database, because every trip there takes longer than all of the work here. */
export async function getConcept(
  db: D1Database,
  id: Id,
  include: readonly ConceptPart[],
): Promise<ConceptDetail> {
  const wants = (part: ConceptPart) => include.includes(part);
  const about = refersTo('questions', 'conceptIds', [id]);
  const inTopics = {
    sql: `t.id IN (SELECT topic_id FROM concept_topics c WHERE c.workspace_id = t.workspace_id AND c.concept_id = ?)`,
    values: [id],
  };
  const found = await read(db, {
    concepts: withIds('concepts', [id]),
    topics: wants('topics') ? select('topics', inTopics) : none('topics'),
    documents: wants('document') ? targetOf(id).documents : none('documents'),
    connections: {
      ...select('relationships', touches(wants('connections') ? [id] : []), 'ORDER BY t.id'),
      also: ENDS,
    },
    kinds: wants('connections') ? all('relationshipTypes') : none('relationshipTypes'),
    nodes: {
      ...(wants('boards') ? nodesOf([id]) : none('boardNodes')),
      also: {
        name: '(SELECT name FROM boards b WHERE b.workspace_id = t.workspace_id AND b.id = t.board_id)',
      },
    },
    questions: wants('questions')
      ? select('questions', about, `ORDER BY ${ORDERS.title}`)
      : none('questions'),
  });
  const [concept] = found.concepts;
  if (!concept) throw notFound('concepts', id);
  const kinds = found.kinds.map(({ value }) => value);
  const { topicIds } = concept.value;
  return {
    ...toConcept(concept),
    ...(wants('topics') && {
      topics: found.topics
        .map(({ value }) => ({
          id: value.id,
          name: value.name,
          isFundamental: value.fundamentalConceptIds.includes(id),
        }))
        .toSorted((left, right) => topicIds.indexOf(left.id) - topicIds.indexOf(right.id)),
    }),
    ...(wants('document') && {
      document: toDocument(textOf(id, { documents: found.documents, concepts: found.concepts })),
    }),
    ...(wants('connections') && {
      connections: found.connections.map((connection) => toConnection(connection, kinds)),
    }),
    ...(wants('boards') && {
      boards: found.nodes.map(({ value, also }) => ({
        id: value.boardId,
        name: also.name ?? '',
      })),
    }),
    ...(wants('questions') && { questions: found.questions.map(toQuestion) }),
  };
}

export function newConcept({ document, references, ...draft }: NewConcept): Step<ConceptAnswer> {
  const text = firstText(document);
  const accepted = acceptReferences(references);
  return {
    load: [
      none('concepts'),
      withIds('topics', draft.topicIds),
      withIds('subpages', draft.subpageIds),
      ...text.load,
    ],
    change: (copy) => {
      requireSubpages(copy, 'concepts', draft.subpageIds);
      requireReferences(copy, 'topics', 'body.topicIds', draft.topicIds);
      const { id } = createConcept(copy, { ...draft, ...(accepted && { references: accepted }) });
      text.write(copy, 'concepts', id);
      return toConcept(copy.found('concepts', id));
    },
  };
}

export const addConcept = (editor: Editor, draft: NewConcept): Promise<ConceptAnswer> =>
  edit(editor, newConcept(draft));

export const conceptChange = (
  id: Id,
  { archived, createdAt, updatedAt, references, ...content }: ConceptChange,
): RecordStep<'concepts', ConceptAnswer> => ({
  table: 'concepts',
  id,
  load: [withIds('topics', content.topicIds), withIds('subpages', content.subpageIds)],
  change: (copy, concept) => {
    requireSubpages(copy, 'concepts', content.subpageIds);
    requireReferences(copy, 'topics', 'body.topicIds', content.topicIds);
    const patch = differing(concept, {
      ...content,
      references: acceptReferences(references, concept.references),
    });
    if (patch) updateConcepts(copy, [id], patch);
    changeArchived(copy, 'concepts', id, archived);
    changeDates(copy, 'concepts', id, { createdAt, updatedAt });
    return toConcept(copy.found('concepts', id));
  },
});

export const changeConcept = (
  editor: Editor,
  id: Id,
  change: ConceptChange,
): Promise<ConceptAnswer> => editRecord(editor, conceptChange(id, change));

export const removalOfConcepts = (ids: readonly Id[]): Removal => {
  const ends = [isOneOf('r.source_id', ids), isOneOf('r.target_id', ids)];
  return {
    load: [
      select('relationships', touches(ids)),
      // Boards remember which connections they hide, and must not keep one that is gone.
      select('boards', {
        sql: `t.id IN (SELECT h.board_id FROM board_hidden_relationships h
        JOIN relationships r ON r.workspace_id = h.workspace_id AND r.id = h.relationship_id
        WHERE h.workspace_id = t.workspace_id AND (${ends.map(({ sql }) => sql).join(' OR ')}))`,
        values: ends.flatMap(({ values }) => values),
      }),
      nodesOf(ids),
      select('questions', refersTo('questions', 'conceptIds', ids)),
      select('topics', refersTo('topics', 'fundamentalConceptIds', ids)),
    ],
    change: (copy) => deleteConcepts(copy, ids),
  };
};

export const removeConcept = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'concepts', id, removalOfConcepts([id]));
