import {
  isSearchSetting,
  isSearchTemplate,
  type ActivityField,
  type ActivityThing,
  type ActivityType,
} from '@/contract';
import {
  CHOICES,
  confidenceLabel,
  type Attempt,
  type Board,
  type BoardFrame,
  type BoardNode,
  type Choice,
  type Concept,
  type Confidence,
  type Field,
  type Folder,
  type PracticeResult,
  type Preferences,
  type Question,
  type QuestionReview,
  type Relationship,
  type RelationshipType,
  type SavedView,
  type SearchFilter,
  type Subpage,
  type TableView,
  type Template,
  type Topic,
} from '@/domain';
import { FIELD_LABELS } from '@/features/history';
import { IS_NEW } from '@/shared/config/space';
import { capitalize, formatDateTime } from '@/shared/lib/format';

const DATES = { createdAt: 'Created', updatedAt: 'Modified', datesSetAt: 'Dates' };
/** What nobody changes, but what follows from something else. */
type Following =
  | 'id'
  | 'reviewCount'
  | 'lastReviewedAt'
  | 'previousConfidence'
  | 'lastResult'
  | 'practicedAt'
  | 'practiceCount'
  | 'previousRating';
type LabelsOf<T> = Record<Exclude<keyof T, Following | keyof typeof DATES>, string>;

/** How the app calls what can be different. The compiler asks for the name of every new field. */
const LABELS: Partial<Record<ActivityType, Readonly<Record<string, string>>>> = {
  concept: {
    ...FIELD_LABELS,
    documentId: 'Text',
    typeId: 'Type',
    missed: 'Missed',
    values: 'Fields',
  } satisfies LabelsOf<Concept>,
  question: {
    ...FIELD_LABELS,
    difficulty: 'Difficulty',
    answerDocumentId: 'Answer',
  } satisfies LabelsOf<Question>,
  topic: {
    name: 'Name',
    description: 'Description',
    color: 'Color',
    parentId: 'Inside',
    fundamentalConceptIds: 'Fundamentals',
    order: 'Order',
  } satisfies LabelsOf<Topic>,
  subpage: {
    scope: 'Place',
    parentId: 'Inside',
    name: 'Name',
    order: 'Order',
  } satisfies LabelsOf<Subpage>,
  board: {
    name: 'Name',
    description: 'Description',
    topicIds: 'Topics',
    subpageIds: 'Pages',
    drawingIds: 'Drawing',
    isMindmap: 'Is a mindmap',
    priority: 'Priority',
    hiddenRelationshipIds: 'Hidden connections',
  } satisfies LabelsOf<Board>,
  connection: {
    sourceId: 'From',
    targetId: 'To',
    typeId: 'Kind',
    directed: 'Has a direction',
    label: 'Label',
    note: 'Note',
  } satisfies LabelsOf<Relationship>,
  'connection kind': {
    name: 'Name',
    inverseName: 'From the other side',
    directed: 'Has a direction',
    color: 'Color',
    line: 'Line',
    order: 'Order',
  } satisfies LabelsOf<RelationshipType>,
  frame: {
    boardId: 'Board',
    title: 'Title',
    color: 'Color',
    x: 'Position',
    y: 'Position',
    width: 'Size',
    height: 'Size',
  } satisfies LabelsOf<BoardFrame>,
  node: {
    boardId: 'Board',
    conceptId: 'Concept',
    x: 'Position',
    y: 'Position',
    width: 'Size',
    height: 'Size',
    shape: 'Shape',
    color: 'Color',
    frameId: 'Frame',
  } satisfies LabelsOf<BoardNode>,
  review: {
    questionId: 'Question',
    reviewedAt: 'Practiced',
    confidence: 'Confidence',
  } satisfies LabelsOf<QuestionReview>,
  attempt: {
    questionId: 'Question',
    documentId: 'Text',
    reviewId: 'Rating',
    plannedMinutes: 'Planned minutes',
    seconds: 'Seconds',
  } satisfies LabelsOf<Attempt>,
  view: {
    name: 'Name',
    scope: 'Place',
    layout: 'Columns and sorting',
    filter: 'Filter',
    subpageIds: 'Pages',
    order: 'Order',
  } satisfies LabelsOf<SavedView>,
  template: {
    name: 'Name',
    documentId: 'Text',
    topicIds: 'Topics',
    order: 'Order',
  } satisfies LabelsOf<Template>,
  field: {
    name: 'Name',
    holds: 'Holds',
    isMultiple: 'Can have several',
    order: 'Order',
  } satisfies LabelsOf<Field>,
  choice: {
    fieldId: 'Field',
    name: 'Name',
    color: 'Color',
    order: 'Order',
  } satisfies LabelsOf<Choice>,
  folder: { name: 'Name', parentId: 'Inside', order: 'Order' } satisfies LabelsOf<Folder>,
  'table view': {
    folderId: 'Folder',
    name: 'Name',
    filter: 'Filter',
    columns: 'Columns',
    layout: 'Columns and sorting',
    defaults: 'What new concepts get',
    practiceOrder: 'Order of practice',
    order: 'Order',
  } satisfies LabelsOf<TableView>,
  result: {
    conceptId: 'Concept',
    rating: 'Result',
    documentId: 'Text',
    seconds: 'Seconds',
  } satisfies LabelsOf<PracticeResult>,
  /** Of a template of the search. Any other setting is one value, which needs no label. */
  setting: {
    name: 'Name',
    types: 'Type',
    boardIds: 'Boards',
    topicIds: 'Topics',
    subpageIds: 'Pages',
    titlesOnly: 'Titles only',
    order: 'Order',
    template: '',
    value: '',
  } satisfies Record<keyof SearchFilter | 'name' | 'order' | 'template' | 'value', string>,
};

/** As in Settings. */
const SETTINGS: Record<keyof Preferences, string> = {
  theme: 'Theme',
  density: 'Table rows',
  interfaceScale: 'Interface size',
  documentWidth: 'Width of documents',
  documentTextSize: 'Text size of documents',
  boardGrid: 'Show grid',
  boardSnap: 'Snap to grid',
  boardMinimap: 'Show overview map',
  boardLabels: IS_NEW ? 'Words of lines' : 'Connection labels',
  boardTool: 'Tool on boards',
  newNodeShape: 'Shape of new concepts',
  explorationDepth: 'Exploration starts with',
};
const PREFERENCE = 'preferences.';
const preferenceOf = (title: string) => title.replace(PREFERENCE, '') as keyof Preferences;

/** What the app calls it. Most settings are only known by the name in which they are stored. */
export function titleOf({ type, id, title }: Pick<ActivityThing, 'type' | 'id' | 'title'>): string {
  if (type !== 'setting') return title;
  if (isSearchTemplate(id)) return `Search template: ${title}`;
  return isSearchSetting(id) ? 'Search begins with' : (SETTINGS[preferenceOf(title)] ?? title);
}

/** A page that was opened before an update can meet a field that is newer. */
const labelOf = (type: ActivityType, name: string): string =>
  ({ ...DATES, ...LABELS[type] })[name] ?? 'Other details';

/** What is no name after "its". */
const IN_SENTENCES: Readonly<Record<string, string>> = {
  archivedAt: 'whether it is archived',
  parentId: 'where it is',
  frameId: 'the frame that it is in',
  sourceId: 'where it begins',
  targetId: 'where it ends',
  directed: 'its direction',
  inverseName: 'its name from the other side',
  reviewedAt: 'when it was practiced',
};
/** For example "its title" and "its topics". */
export const forSentence = (type: ActivityType, fields: readonly string[]): string[] => [
  ...new Set(
    fields.map((name) => IN_SENTENCES[name] ?? `its ${labelOf(type, name).toLowerCase()}`),
  ),
];

const TEXTS = ['documentId', 'answerDocumentId'];
export const areTexts = (fields: readonly string[]): boolean =>
  fields.length > 0 && fields.every((name) => TEXTS.includes(name));

/** Their values are numbers of the canvas, or too much to be read here. */
const WITHOUT_VALUE = new Set(['x', 'y', 'width', 'height', 'order', 'layout', 'filter', 'defaults']);
/** One of a few words, which are written in small letters. Everything else is shown as it was written. */
const CHOSEN = new Set(['status', 'priority', 'color', 'shape', 'line', 'scope', 'directed']);

/** A field as the app shows it. Without values when it only says that something is different. */
export interface FieldInWords {
  label: string;
  /** Of a list, what was taken out and what was added. */
  isList: boolean;
  values: { from: string; to: string } | null;
}

export function fieldsInWords(
  { type, title }: Pick<ActivityThing, 'type' | 'title'>,
  fields: readonly ActivityField[],
): FieldInWords[] {
  const all = fields.map(({ name, from, to, isList }): FieldInWords => {
    const say = (value: string) =>
      name === 'value' ? sayChoice(preferenceOf(title), value) : sayValue(name, value);
    const hasValues = !WITHOUT_VALUE.has(name) && !(isList && !from && !to);
    return {
      label: labelOf(type, name),
      isList,
      values: hasValues ? { from: say(from), to: say(to) } : null,
    };
  });
  // A place has two coordinates, but is one thing.
  return all.filter(({ label }, index) => all.findIndex((it) => it.label === label) === index);
}

function sayValue(name: string, value: string): string {
  if (name === 'confidence') return confidenceLabel(value ? (Number(value) as Confidence) : null);
  if (name === 'archivedAt') return value ? `Since ${formatDateTime(value)}` : 'Not archived';
  if (name.endsWith('At') && value) return formatDateTime(value);
  if (name === 'template') return value || 'Everything';
  // The app calls a subpage a page.
  if (name === 'types') return capitalize(value.replace('subpage', 'page'));
  return CHOSEN.has(name) ? capitalize(value) : value;
}

/** Without a value, the first one applies. */
function sayChoice(name: keyof Preferences, value: string): string {
  const chosen = value || String(CHOICES[name]?.[0] ?? '');
  if (name === 'boardLabels' && chosen === 'auto') return 'When needed';
  return capitalize(chosen.replace(/^true$/, 'yes').replace(/^false$/, 'no'));
}
