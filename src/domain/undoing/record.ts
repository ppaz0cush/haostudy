import { gatherValues, spreadValues } from '../field-values';
import { isSame } from '../same';
import { textFieldsOf } from '../references';
import type { CollectionName, Collections } from '../transaction';
import { NO_DATES, revertedProperties, SUMMARY, type IsList } from './fields';

type AnyRecord = Collections[CollectionName];
type Fields = Record<string, unknown>;

/** They change with something else, so they tell nothing about somebody having worked on the record itself. */
const UNSEEN = [
  ...Object.keys(NO_DATES),
  'order',
  'reviewCount',
  'lastReviewedAt',
  'previousConfidence',
  'previousRating',
  ...SUMMARY,
];
/** They go back together with the reviews that they come from. */
const RATED = ['confidence', 'reviewCount', 'lastReviewedAt', ...SUMMARY];
const PLACE = ['x', 'y', 'frameId'];
const LOOK = [...PLACE, 'width', 'height', 'shape', 'color'];

interface Change {
  before: AnyRecord;
  after: AnyRecord;
  /** What an earlier attempt could not take back. The other fields are done, and may have been changed since. */
  only?: readonly string[];
}

/**
 * What takes the change of a record back although others may have changed it since, and the fields that stay because of
 * that. A text that was begun stays with its record: it may have been continued, and has rules of its own.
 */
export function takeBackFields(
  collection: CollectionName,
  { before, after, only }: Change,
  current: AnyRecord,
  isList: IsList,
): { patch: Partial<AnyRecord>; stayed: string[] } {
  const [old, left, now] = [before, after, current].map(spreadValues);
  const isAt = (place: Fields) => PLACE.every((field) => isSame(now![field], place[field]));
  const separate = [...RATED, ...textFieldsOf(collection)];
  const changed = Object.keys({ ...old, ...left }).filter(
    (field) =>
      !isSame(old![field], left![field]) &&
      !separate.includes(field) &&
      (!only || only.includes(field) || field === 'updatedAt'),
  );
  // A place is one value: what somebody has moved up since does not jump to the left, or into another frame.
  const returning = changed.filter((field) => !PLACE.includes(field) || isAt(left!));
  const restoresDates = !only && !isSame(old!.datesSetAt, left!.datesSetAt);
  const target = { ...left, ...Object.fromEntries(returning.map((it) => [it, old![it]])) };
  const patch: Fields = revertedProperties(target, left!, now!, restoresDates, isList);
  const isSeen = (field: string) => (restoresDates ? field !== 'datesSetAt' : !(field in NO_DATES));
  const hasEffect = Object.keys(patch).some((it) => isSeen(it) && !isSame(patch[it], now![it]));
  const isChangedSince = (field: string) =>
    PLACE.includes(field)
      ? !isAt(left!) && !isAt(old!)
      : !isSame(now![field], left![field]) && !isSame(now![field], old![field]);
  return {
    patch: hasEffect ? gatherValues(current, patch) : {},
    stayed: changed.filter(
      (field) =>
        !UNSEEN.includes(field) &&
        !isList(field, old![field], left![field], now![field]) &&
        isChangedSince(field),
    ),
  };
}

/** The fields in which somebody has worked on a record. How it is arranged on a board can be left out. */
export function workedOnFields(left: AnyRecord, found: AnyRecord, isArranging = false): string[] {
  const [had, has] = [left, found].map(spreadValues);
  const ignored = [...UNSEEN, ...(isArranging ? [...LOOK, 'hiddenRelationshipIds'] : [])];
  return Object.keys({ ...had, ...has }).filter(
    (field) => !ignored.includes(field) && !isSame(had![field], has![field]),
  );
}
