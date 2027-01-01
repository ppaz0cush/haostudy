import {
  ASKS_ABOUT,
  COLLECTION_NAMES,
  documentToPlainText,
  IDEA_TYPE_ID,
  markdownToBlocks,
  STARTING_RECORDS,
  type Collections,
  type Concept,
  type Drawing,
  type FieldValue,
  type Id,
  type PracticeResult,
  type Rating,
  type RelationshipType,
  type RichDocument,
} from '@/domain';
import { parseRelations } from '../content-types';
import { catalog } from '../load-content';
import { createRandom } from '../random';
import { LIFE_FILES, TECH_FILES, type ExampleFile } from './content';
import { LIFE_DRAWINGS, TECH_DRAWINGS } from './drawings';
import { LIFE_FIELDS, LIFE_FOLDERS, TECH_FIELDS, TECH_FOLDERS } from './folders';

export interface ExampleWorkspace {
  collections: { [K in keyof Collections]: Collections[K][] };
  documents: RichDocument[];
  drawings: Drawing[];
  attachments: never[];
}

const EXAMPLES = {
  tech: {
    files: TECH_FILES,
    drawings: TECH_DRAWINGS,
    folders: TECH_FOLDERS,
    own: TECH_FIELDS,
    kinds: [ASKS_ABOUT],
  },
  life: {
    files: LIFE_FILES,
    drawings: LIFE_DRAWINGS,
    folders: LIFE_FOLDERS,
    own: LIFE_FIELDS,
    kinds: [],
  },
} as const;

const DAY = 86_400_000;

/** Everything that is in the workspace then, also what each has from the beginning. Only dates depend on `now`. */
export function generateExample(
  space: 'tech' | 'life',
  now: number = Date.now(),
): ExampleWorkspace {
  const { files, drawings, folders, own, kinds } = EXAMPLES[space];
  const random = createRandom(7);
  const daysAgo = (days: number) => new Date(now - days * DAY).toISOString();
  const history = () => {
    const created = random.int(40, 260) + random.next();
    return { createdAt: daysAgo(created), updatedAt: daysAgo(created * random.next() ** 2) };
  };
  const atFirst = { createdAt: daysAgo(270), updatedAt: daysAgo(270) };
  const starting = STARTING_RECORDS[space];
  const merged = <K extends 'topics' | 'concepts'>(part: K) =>
    Object.entries(Object.assign({}, ...files.map((file) => file[part])) as ExampleFile[K]);

  const documents: RichDocument[] = [];
  const practiceResults: PracticeResult[] = [];
  const concepts = (merged('concepts') as [string, ExampleFile['concepts'][string]][]).map(
    ([key, content]): Concept => {
      const id = `cpt_${key}`;
      const dates = history();
      const documentId = content.page ? `doc_${key}` : null;
      if (documentId) {
        const blocks = markdownToBlocks(content.page!, `${documentId}-`);
        documents.push({
          id: documentId,
          format: 'blocks',
          formatVersion: 1,
          blocks,
          plainText: documentToPlainText(blocks),
          ...dates,
        });
      }
      const results = resultsOf(id, content.practiced ?? [], daysAgo);
      practiceResults.push(...results);
      const last = results.at(-1);
      const values: Record<Id, FieldValue> = {
        ...(content.kind && { fld_kind: [`cho_${content.kind}`] }),
        ...(content.minutes && { fld_minutes: content.minutes }),
        ...(content.amount && { fld_amount: content.amount }),
      };
      return {
        id,
        title: content.name.trim(),
        description: '',
        topicIds: content.topics.map((topic) => `top_${topic}`),
        subpageIds: [],
        status: content.status,
        priority: content.priority,
        documentId,
        archivedAt: null,
        typeId: content.type ? `cho_${content.type}` : IDEA_TYPE_ID,
        missed: content.missed ?? '',
        lastResult: last?.rating ?? null,
        practicedAt: last?.practicedAt ?? null,
        practiceCount: results.length,
        values,
        ...dates,
        datesSetAt: null,
      };
    },
  );

  const relationshipTypes: RelationshipType[] = [
    ...Object.entries(catalog.relationshipTypes).map(([key, { inverse, ...type }], order) => ({
      id: `rlt_${key}`,
      ...type,
      inverseName: inverse,
      order,
      ...atFirst,
    })),
    ...kinds,
  ];
  const directed = new Map(relationshipTypes.map((type) => [type.id, type.directed]));
  const line = (source: string, type: string, target: string, label = '', note = '') => ({
    id: `rel_${source}--${target}`,
    sourceId: `cpt_${source}`,
    targetId: `cpt_${target}`,
    typeId: `rlt_${type}`,
    directed: directed.get(`rlt_${type}`) ?? false,
    label,
    note: note.trim(),
    ...atFirst,
  });

  return {
    collections: {
      ...(Object.fromEntries(
        COLLECTION_NAMES.map((name) => [name, []]),
      ) as unknown as ExampleWorkspace['collections']),
      topics: (merged('topics') as [string, ExampleFile['topics'][string]][]).map(
        ([key, { name, color, in: above }], order) => ({
          id: `top_${key}`,
          name,
          color,
          description: '',
          parentId: above ? `top_${above}` : null,
          fundamentalConceptIds: [],
          order,
          ...atFirst,
        }),
      ),
      concepts,
      relationshipTypes,
      relationships: files.flatMap((file) => [
        ...parseRelations(file.lines).relations.map(({ source, type, target, label }) =>
          line(source, type, target, label, file['line-notes']?.[`${source}--${target}`]),
        ),
        ...Object.entries(file.concepts).flatMap(([key, { asks = [] }]) =>
          asks.map((about) => line(key, 'asks-about', about)),
        ),
      ]),
      fields: [
        ...starting.fields,
        ...own.fields.map((field, index) => ({
          ...field,
          isMultiple: false,
          order: index + 1,
          ...atFirst,
        })),
      ],
      choices: [
        ...starting.choices,
        ...own.choices.map((choice, index) => ({ ...choice, order: index + 10, ...atFirst })),
      ],
      folders: folders.map(({ id, name, parentId }, order) => ({
        id,
        name,
        parentId,
        order,
        ...atFirst,
      })),
      tableViews: folders.flatMap(({ id: folderId, views }) =>
        views.map((view, order) => ({ ...view, folderId, order, ...atFirst })),
      ),
      practiceResults,
    },
    documents,
    drawings: drawings.map((drawing) => ({
      ...drawing,
      preview: null,
      conflicts: [],
      ...atFirst,
    })),
    attachments: [],
  };
}

function resultsOf(
  conceptId: Id,
  practiced: readonly string[],
  daysAgo: (days: number) => string,
): PracticeResult[] {
  let previousRating: Rating | null = null;
  return practiced.map((written, index) => {
    const [days, rating] = written.split(' ') as [string, Rating];
    const practicedAt = daysAgo(Number(days));
    const result: PracticeResult = {
      id: `res_${conceptId.slice(4)}-${index}`,
      conceptId,
      practicedAt,
      rating,
      previousRating,
      documentId: null,
      seconds: null,
      createdAt: practicedAt,
      updatedAt: practicedAt,
    };
    previousRating = rating;
    return result;
  });
}
