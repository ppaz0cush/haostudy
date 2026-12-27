import type { ActivityField, ActivityThing, ActivityType } from '@/contract';
import {
  CHOICES,
  confidenceLabel,
  type Attempt,
  type Board,
  type BoardNode,
  type Confidence,
  type Preferences,
  type QuestionReview,
  type Relationship,
  type RelationshipType,
  type SavedView,
  type Subpage,
  type Template,
  type Topic,
} from '@/domain';
import { FIELD_LABELS } from '@/features/history';
import { capitalize, formatDateTime } from '@/shared/lib/format';

/** What an AI cannot change, or what is listed as a text of its own. */
type NotListed =
  'id' | 'createdAt' | 'updatedAt' | 'datesSetAt' | 'documentId' | 'previousConfidence';
type LabelsOf<T> = Record<Exclude<keyof T, NotListed>, string>;

/** How the app calls what can be different. The compiler asks for the name of every new field. */
const LABELS: Partial<Record<ActivityType, Readonly<Record<string, string>>>> = {
  concept: FIELD_LABELS,
  question: FIELD_LABELS,
  topic: {
    name: 'Name',
    description: 'Description',
    color: 'Color',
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
    hiddenRelationshipIds: 'Hidden connections',
  } satisfies LabelsOf<Board>,
  connection: {
    sourceId: 'From',
    targetId: 'To',
    typeId: 'Kind',
    directed: 'Has a direction',
    label: 'Label',
  } satisfies LabelsOf<Relationship>,
  'connection kind': {
    name: 'Name',
    inverseName: 'From the other side',
    directed: 'Has a direction',
    color: 'Color',
    line: 'Line',
    order: 'Order',
  } satisfies LabelsOf<RelationshipType>,
  node: {
    boardId: 'Board',
    conceptId: 'Concept',
    x: 'Position',
    y: 'Position',
    width: 'Size',
    height: 'Size',
    shape: 'Shape',
    color: 'Color',
  } satisfies LabelsOf<BoardNode>,
  review: {
    questionId: 'Question',
    reviewedAt: 'Practiced',
    confidence: 'Confidence',
  } satisfies LabelsOf<QuestionReview>,
  attempt: {
    questionId: 'Question',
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
  template: { name: 'Name', order: 'Order' } satisfies LabelsOf<Template>,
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
  boardLabels: 'Connection labels',
  boardTool: 'Tool on boards',
  newNodeShape: 'Shape of new concepts',
  explorationDepth: 'Exploration starts with',
};
const PREFERENCE = 'preferences.';
const preferenceOf = (title: string) => title.replace(PREFERENCE, '') as keyof Preferences;

/** What the app calls it. A setting is only known by the name in which it is stored. */
export const titleOf = ({ type, title }: Pick<ActivityThing, 'type' | 'title'>): string =>
  type === 'setting' ? (SETTINGS[preferenceOf(title)] ?? title) : title;

export const labelsOf = (type: ActivityType, fields: readonly string[]): string[] => [
  ...new Set(fields.map((name) => LABELS[type]?.[name] ?? capitalize(name))),
];

/** Their values are numbers of the canvas, or too much to be read here. */
const WITHOUT_VALUE = new Set(['x', 'y', 'width', 'height', 'order', 'layout', 'filter']);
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
      type === 'setting' ? sayChoice(preferenceOf(title), value) : sayValue(name, value);
    const hasValues = !WITHOUT_VALUE.has(name) && !(isList && !from && !to);
    return {
      label: type === 'setting' ? '' : labelsOf(type, [name])[0]!,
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
  return CHOSEN.has(name) ? capitalize(value) : value;
}

/** Without a value, the first one applies. */
function sayChoice(name: keyof Preferences, value: string): string {
  const chosen = value || String(CHOICES[name]?.[0] ?? '');
  if (name === 'boardLabels' && chosen === 'auto') return 'When needed';
  return capitalize(chosen.replace(/^true$/, 'yes').replace(/^false$/, 'no'));
}
