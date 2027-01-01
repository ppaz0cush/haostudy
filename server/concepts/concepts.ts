import {
  createConcept,
  deleteConcepts,
  itemsAbove,
  nearestTopics,
  TYPE_FIELD_ID,
  updateConcepts,
  type Id,
} from '@/domain';
import { firstText } from '../documents/new-text';
import { textOf, toDocument } from '../documents/read';
import { targetOf } from '../documents/target';
import { findChoice } from '../fields/names';
import { namesIn, writeValues } from '../fields/values';
import { ApiError } from '../http/errors';
import { touches } from '../lines/lines';
import { ENDS, toLine } from '../lines/schema';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { changeDates, ORDERS } from '../shared/fields';
import { requireFreeNames, withNames } from '../shared/names';
import { listPage, type Page } from '../shared/pages';
import { read, readRecord } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import { all, belongsTo, none, select, withIds } from '../shared/selection';
import { within, type RecordStep, type Step } from '../shared/steps';
import { matchesTable } from '../shared/table-filter';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { conceptsIn, toTableFilter } from '../table-views/filter';
import { readNames } from '../table-views/table-views';
import { findPlacesOf } from '../uses/appears';
import { whyNever } from '../workspaces/spaces';
import { isDue, listForPractice } from './practice-order';
import {
  toConcept,
  type ConceptAnswer,
  type ConceptChange,
  type ConceptDetail,
  type ConceptFilter,
  type ConceptPart,
  type NewConcept,
} from './schema';

/** What the table of the app shows with these filters, see `filterTable` in the domain. */
export async function listConcepts(
  db: D1Database,
  { tableViewId, due, sort = 'modified', timeZone = 'UTC', limit, offset, ...given }: ConceptFilter,
): Promise<Page<ConceptAnswer>> {
  const [names, view, { concepts }] = await Promise.all([
    readNames(db),
    tableViewId ? readRecord(db, 'tableViews', tableViewId) : null,
    read(db, { concepts: withIds('concepts', conceptsIn(given)) }),
  ]);
  const known = { ...names, concepts: new Set(concepts.map(({ id }) => id)) };
  if (!known.isPracticed && (due || sort === 'practice')) {
    throw new ApiError('bad_request', 'Nothing is practiced in Life. Only Tech has practice');
  }
  const filter = within('', () => toTableFilter(given, known));
  const filters = view ? [view.value.filter, filter] : [filter];
  const { condition, before, isComplete } = await matchesTable(db, filters, known, { timeZone });
  const list = {
    conditions: [condition, ...(due ? [isDue(timeZone)] : [])],
    before,
    isComplete,
    limit,
    offset,
    convert: (found: Parameters<typeof toConcept>[0]) => toConcept(found, known),
  };
  if (sort === 'practice') return listForPractice(db, list);
  return listPage(db, { ...list, table: 'concepts', order: ORDERS[sort] });
}

/** Few questions to the database, because every trip there takes longer than all of the work here. */
export async function getConcept(
  db: D1Database,
  id: Id,
  include: readonly ConceptPart[],
): Promise<ConceptDetail> {
  const wants = (part: ConceptPart) => include.includes(part);
  const [known, places, found] = await Promise.all([
    readNames(db),
    wants('appearsIn') ? findPlacesOf(db, id) : [],
    read(db, {
      concepts: withIds('concepts', [id]),
      documents: wants('document') ? targetOf(id).documents : none('documents'),
      lines: {
        ...select('relationships', touches(wants('lines') ? [id] : []), 'ORDER BY t.id'),
        also: ENDS,
      },
      kinds: wants('lines') ? all('relationshipTypes') : none('relationshipTypes'),
    }),
  ]);
  const [concept] = found.concepts;
  if (!concept) throw notFound('concepts', id);
  const kinds = found.kinds.map(({ value }) => value);
  return {
    ...toConcept(concept, known),
    ...(wants('topics') && {
      topics: concept.value.topicIds.flatMap((topicId) => {
        const topic = known.topics.get(topicId);
        if (!topic) return [];
        const above = itemsAbove(known.topics, topicId).map(({ name }) => name);
        return [{ id: topicId, name: topic.name, above }];
      }),
    }),
    ...(wants('document') && {
      document: toDocument(textOf(id, { documents: found.documents, concepts: found.concepts })),
    }),
    ...(wants('lines') && { lines: found.lines.map((line) => toLine(line, kinds)) }),
    ...(wants('appearsIn') && { appearsIn: places }),
  };
}

/** What a type, topics and values can name. All of them are small. */
const NAMED = [all('fields'), all('choices'), all('topics')];

/** What was sent, as the record has it. */
function contentOf(
  copy: WorkingCopy,
  {
    type,
    topicIds,
    title,
    otherNames,
    status,
    priority,
    missed,
  }: Omit<ConceptChange, 'fields' | 'createdAt' | 'updatedAt'>,
) {
  requireReferences(copy, 'topics', 'body.topicIds', topicIds);
  const aboutPractice =
    type?.trim().toLowerCase() === 'question' ? 'type' : missed === undefined ? null : 'missed';
  const never = aboutPractice && whyNever(copy.space, 'practiceResults');
  if (never) throw new ApiError('bad_request', `body.${aboutPractice}: ${never}`);
  const topics = { get: (id: Id) => copy.get('topics', id) };
  return {
    ...(title !== undefined && { title }),
    ...(otherNames && { otherNames }),
    ...(status && { status }),
    ...(priority && { priority }),
    ...(missed !== undefined && { missed }),
    ...(type !== undefined && {
      typeId: findChoice(namesIn(copy), TYPE_FIELD_ID, type, 'body.type').id,
    }),
    // As everywhere in the app: the nearest ones say the rest.
    ...(topicIds && { topicIds: nearestTopics(topics, topicIds) }),
  };
}

const answerFrom = (copy: WorkingCopy, id: Id): ConceptAnswer =>
  toConcept(copy.found('concepts', id), { ...namesIn(copy), isPracticed: copy.space !== 'life' });

const namesSent = ({ title, otherNames = [] }: Pick<ConceptChange, 'title' | 'otherNames'>) => [
  ...(title === undefined ? [] : [title]),
  ...otherNames,
];

export function newConcept({ document, fields, ...draft }: NewConcept): Step<ConceptAnswer> {
  const text = firstText(document);
  return {
    load: [withNames(namesSent(draft)), ...NAMED, ...text.load],
    change: (copy) => {
      requireFreeNames(copy, draft);
      const { id } = createConcept(copy, { ...contentOf(copy, draft), title: draft.title });
      writeValues(copy, id, fields);
      text.write(copy, 'concepts', id);
      return answerFrom(copy, id);
    },
  };
}

export const addConcept = (editor: Editor, draft: NewConcept): Promise<ConceptAnswer> =>
  edit(editor, newConcept(draft));

export const conceptChange = (
  id: Id,
  { createdAt, updatedAt, fields, ...content }: ConceptChange,
): RecordStep<'concepts', ConceptAnswer> => ({
  table: 'concepts',
  id,
  load: [...NAMED, ...(namesSent(content).length > 0 ? [withNames(namesSent(content))] : [])],
  change: (copy, concept) => {
    requireFreeNames(copy, content, concept);
    const patch = differing(concept, contentOf(copy, content));
    if (patch) updateConcepts(copy, [id], patch);
    writeValues(copy, id, fields);
    changeDates(copy, 'concepts', id, { createdAt, updatedAt });
    return answerFrom(copy, id);
  },
});

export const changeConcept = (
  editor: Editor,
  id: Id,
  change: ConceptChange,
): Promise<ConceptAnswer> => editRecord(editor, conceptChange(id, change));

/** With their lines and results. Their pages and drawings stay where they are, and come back with them. */
export const removalOfConcepts = (ids: readonly Id[]): Removal => ({
  load: [
    select('relationships', touches(ids)),
    select('practiceResults', belongsTo(ids, 'practice_results_by_concept')),
  ],
  change: (copy) => deleteConcepts(copy, ids),
});

export const removeConcept = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'concepts', id, removalOfConcepts([id]));
