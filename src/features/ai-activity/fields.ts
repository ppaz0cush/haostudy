import type { ActivityField, ActivityThing, ActivityType } from '@/contract';
import {
  CHOICES,
  type Choice,
  type Concept,
  type Field,
  type Folder,
  type PracticeResult,
  type Preferences,
  type Relationship,
  type RelationshipType,
  type TableView,
  type Topic,
} from '@/domain';
import { FIELD_LABELS } from '@/features/history';
import { capitalize, formatDateTime } from '@/shared/lib/format';

const DATES = { createdAt: 'Created', updatedAt: 'Modified', datesSetAt: 'Dates' };
/** What nobody changes, but what follows from something else. */
type Following = 'id' | 'lastResult' | 'practicedAt' | 'practiceCount' | 'previousRating';
type LabelsOf<T> = Record<Exclude<keyof T, Following | keyof typeof DATES>, string>;

/** How the app calls what can be different. The compiler asks for the name of every new field. */
const LABELS: Partial<Record<ActivityType, Readonly<Record<string, string>>>> = {
  concept: { ...FIELD_LABELS, documentId: 'Page', values: 'Fields' } satisfies LabelsOf<Concept>,
  topic: {
    name: 'Name',
    color: 'Color',
    parentId: 'Inside',
    order: 'Order',
  } satisfies LabelsOf<Topic>,
  line: {
    sourceId: 'From',
    targetId: 'To',
    typeId: 'Kind',
    directed: 'Has a direction',
    label: 'Label',
    note: 'Note',
  } satisfies LabelsOf<Relationship>,
  'kind of line': {
    name: 'Name',
    inverseName: 'From the other side',
    directed: 'Has a direction',
    color: 'Color',
    line: 'Line',
    order: 'Order',
  } satisfies LabelsOf<RelationshipType>,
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
  result: { conceptId: 'Concept', rating: 'Result' } satisfies LabelsOf<PracticeResult>,
  /** It is one value, which needs no label. */
  setting: { value: '' },
  'page of Render': {
    title: 'Title',
    link: 'Link',
    sha256: 'HTML',
    archivedAt: 'In the archive',
    isPublic: 'Public',
    remembered: 'Ticked and written there',
  },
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
  boardLabels: 'Words of lines',
  boardTool: 'Tool in knowledge graphs',
  newNodeShape: 'Shape of new concepts',
  explorationDepth: 'Exploration starts with',
};
const PREFERENCE = 'preferences.';
const preferenceOf = (title: string) => title.replace(PREFERENCE, '') as keyof Preferences;

/** What the app calls it. Most settings are only known by the name in which they are stored. */
export function titleOf({ type, title }: Pick<ActivityThing, 'type' | 'title'>): string {
  if (type !== 'setting') return title;
  return SETTINGS[preferenceOf(title)] ?? title;
}

/** A page that was opened before an update can meet a field that is newer. */
const labelOf = (type: ActivityType, name: string): string =>
  ({ ...DATES, ...LABELS[type] })[name] ?? 'Other details';

/** What is no name after "its". */
const IN_SENTENCES: Readonly<Record<string, string>> = {
  parentId: 'where it is',
  sourceId: 'where it begins',
  targetId: 'where it ends',
  directed: 'its direction',
  inverseName: 'its name from the other side',
  practicedAt: 'when it was practiced',
  sha256: 'its HTML',
  archivedAt: 'whether it is in the archive',
  isPublic: 'who can open it',
  remembered: 'what is ticked and written there',
};
/** For example "its title" and "its topics". */
export const forSentence = (type: ActivityType, fields: readonly string[]): string[] => [
  ...new Set(
    fields.map((name) => IN_SENTENCES[name] ?? `its ${labelOf(type, name).toLowerCase()}`),
  ),
];

export const areTexts = (fields: readonly string[]): boolean =>
  fields.length > 0 && fields.every((name) => name === 'documentId');

/** Their values are too much to be read here. */
const WITHOUT_VALUE = new Set(['order', 'layout', 'filter', 'defaults', 'sha256', 'archivedAt']);
/** One of a few words, which are written in small letters. Everything else is shown as it was written. */
const CHOSEN = new Set(['status', 'priority', 'rating', 'color', 'line', 'directed']);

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
  return fields.map(({ name, from, to, isList }): FieldInWords => {
    const say = (value: string) =>
      name === 'value' ? sayChoice(preferenceOf(title), value) : sayValue(name, value);
    const hasValues = !WITHOUT_VALUE.has(name) && !(isList && !from && !to);
    return {
      label: labelOf(type, name),
      isList,
      values: hasValues ? { from: say(from), to: say(to) } : null,
    };
  });
}

function sayValue(name: string, value: string): string {
  if (name.endsWith('At') && value) return formatDateTime(value);
  return CHOSEN.has(name) ? capitalize(value) : value;
}

/** Without a value, the first one applies. */
function sayChoice(name: keyof Preferences, value: string): string {
  const chosen = value || String(CHOICES[name]?.[0] ?? '');
  if (name === 'boardLabels' && chosen === 'auto') return 'When needed';
  return capitalize(chosen.replace(/^true$/, 'yes').replace(/^false$/, 'no'));
}
