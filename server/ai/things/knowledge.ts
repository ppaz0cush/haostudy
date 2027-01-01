import { itemsAbove, type Id } from '@/domain';
import { getConcept, listConcepts } from '../../concepts/concepts';
import { getField } from '../../fields/fields';
import { getLineKind } from '../../lines/kinds';
import { getLine, listLines } from '../../lines/lines';
import type { LineAnswer } from '../../lines/schema';
import { listResults } from '../../practice/results';
import { toResult } from '../../practice/schema';
import { findAllPublic } from '../../public/links';
import { readRecord } from '../../shared/read';
import { readNames } from '../../table-views/table-views';
import { getTopic } from '../../topics/topics';
import { spaceIn } from '../../workspaces/spaces';
import { PATHS } from '../addresses';
import { listed, paragraphs, textVersionOf, type Reader } from './thing';

/** As one of its two concepts sees it. */
const seenFrom = (conceptId: Id, line: LineAnswer) => {
  const { id, version, reads, source, target, directed, kindId, label, note } = line;
  const isSource = source.id === conceptId;
  return {
    reads,
    direction: directed ? (isSource ? 'outgoing' : 'incoming') : 'both',
    concept: isSource ? target : source,
    id,
    version,
    kindId,
    ...(label && { label }),
    ...(note && { note }),
  };
};

const SHOWN_RESULTS = 10;

/** The link of a shared concept is its id. */
export const READ_BY_OTHERS =
  'The user has shared this page: everybody who has its link can read its name and its text with the drawings, also what is written there from now on. Nothing private belongs there';

export const readConcept: Reader = async ({ DB: db }, id) => {
  const parts = ['document', 'lines', 'appearsIn', 'topics'] as const;
  const isPracticed = spaceIn(db) !== 'life';
  const [concept, shared, results] = await Promise.all([
    getConcept(db, id, [...parts]),
    findAllPublic(db, [id]),
    isPracticed ? listResults(db, id, { limit: SHOWN_RESULTS, offset: 0 }) : null,
  ]);
  const { document, lines = [], appearsIn = [], title, type, topicIds: _, ...rest } = concept;
  return {
    title,
    text: document?.markdown ?? '',
    path: PATHS.concept(id),
    fields: {
      ...(type && { type }),
      ...rest,
      ...textVersionOf(document),
      ...(shared.size > 0 && { isPublic: READ_BY_OTHERS }),
    },
    lists: {
      lines: {
        items: lines.map((line) => seenFrom(id, line)),
        rest: 'list_records with `kind` lines and `conceptIds`',
      },
      appearsIn: { items: appearsIn, rest: 'list_records with `kind` mentions and `of`' },
      ...(results && {
        results: {
          items: results.items.map(({ id: resultId, practicedAt, rating }) => ({
            id: resultId,
            practicedAt,
            rating,
          })),
          total: results.total,
          rest: 'list_records with `kind` results and `conceptId`',
        },
      }),
    },
  };
};

/** The first concepts that a filter finds. */
export async function firstOf(db: D1Database, filter: Parameters<typeof listConcepts>[1]) {
  const { items, total } = await listConcepts(db, { sort: 'title', ...filter });
  const { limit: _, offset: __, ...given } = filter;
  return {
    items: items.map(({ id, title, type, status }) => ({ id, title, type, status })),
    total,
    rest: `list_records with ${JSON.stringify({ kind: 'concepts', ...given })}`,
  };
}
const FIRST = { limit: 100, offset: 0 };

export const readTopic: Reader = async ({ DB: db }, id) => {
  const [{ name, ...fields }, { topics }, concepts] = await Promise.all([
    getTopic(db, id),
    readNames(db),
    firstOf(db, { topicIds: [id], ...FIRST }),
  ]);
  const above = itemsAbove(topics, id).map((topic) => topic.name);
  const below = [...topics.values()].filter(({ parentId }) => parentId === id);
  return {
    title: name,
    text: paragraphs(
      above.length > 0 ? `A topic below ${above.join(', which is below ')}.` : 'A topic.',
      listed(
        'The topics directly below it:',
        below.map((topic) => `${topic.name} (${topic.id})`),
      ),
      'Its concepts are in `metadata`, also those of the topics below it.',
    ),
    path: PATHS.topic(),
    fields,
    lists: { concepts },
  };
};

export const readField: Reader = async ({ DB: db }, id) => {
  const { name, ...fields } = await getField(db, id);
  return {
    title: name,
    text:
      fields.id === 'fld_type'
        ? 'What a concept is. Every concept has one of these choices as its `type`.'
        : `A field that the user has made. It holds ${fields.holds === 'choices' ? `choices, of which a concept can have ${fields.isMultiple ? 'several' : 'one'}` : `a ${fields.holds}`}.`,
    path: PATHS.field(),
    fields,
  };
};

export const readChoice: Reader = async ({ DB: db }, id) => {
  const { value, version } = await readRecord(db, 'choices', id);
  const field = await getField(db, value.fieldId);
  const filter =
    field.id === 'fld_type'
      ? { type: [id] }
      : { where: [{ field: field.id, operator: 'any' as const, value: [id] }] };
  return {
    title: value.name,
    text:
      field.id === 'fld_type' ? 'A type of concepts.' : `A choice of the field "${field.name}".`,
    path: PATHS.field(),
    fields: { ...value, version },
    lists: { concepts: await firstOf(db, { ...filter, ...FIRST }) },
  };
};

export const readLine: Reader = async ({ DB: db }, id) => {
  const line = await getLine(db, id);
  return {
    title: line.reads,
    text: paragraphs(line.reads, line.note),
    // It has no page. Both of its concepts show it.
    path: PATHS.concept(line.source.id),
    fields: line,
  };
};

export const readLineKind: Reader = async ({ DB: db }, id) => {
  const [kind, { items, total }] = await Promise.all([
    getLineKind(db, id),
    listLines(db, { kindIds: [id], limit: 50, offset: 0 }),
  ]);
  const { name, inverseName, directed } = kind;
  return {
    title: name,
    text: directed
      ? `A line of this kind reads "A ${name} B", and from the other side "B ${inverseName} A".`
      : `A line of this kind reads "A ${name} B", which says the same from both sides.`,
    path: PATHS.lineKind(),
    fields: kind,
    lists: {
      lines: {
        items: items.map(({ id: lineId, reads }) => ({ id: lineId, reads })),
        total,
        rest: 'list_records with `kind` lines and `kindIds`',
      },
    },
  };
};

export const readResult: Reader = async ({ DB: db }, id) => {
  const result = toResult(await readRecord(db, 'practiceResults', id));
  const { value } = await readRecord(db, 'concepts', result.conceptId);
  return {
    title: value.title,
    text: `The user has practiced this on ${result.practicedAt}, with the result: ${result.rating}.`,
    path: PATHS.concept(result.conceptId),
    fields: result,
  };
};
