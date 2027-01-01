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
  'previousRating',
  ...SUMMARY,
];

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
  // A summary goes back together with the results that it comes from.
  const separate = [...SUMMARY, ...textFieldsOf(collection)];
  const changed = Object.keys({ ...old, ...left }).filter(
    (field) =>
      !isSame(old![field], left![field]) &&
      !separate.includes(field) &&
      (!only || only.includes(field) || field === 'updatedAt'),
  );
  const restoresDates = !only && !isSame(old!.datesSetAt, left!.datesSetAt);
  const target = { ...left, ...Object.fromEntries(changed.map((it) => [it, old![it]])) };
  const patch: Fields = revertedProperties(target, left!, now!, restoresDates, isList);
  const isSeen = (field: string) => (restoresDates ? field !== 'datesSetAt' : !(field in NO_DATES));
  const hasEffect = Object.keys(patch).some((it) => isSeen(it) && !isSame(patch[it], now![it]));
  const isChangedSince = (field: string) =>
    !isSame(now![field], left![field]) && !isSame(now![field], old![field]);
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

/** The fields in which somebody has worked on a record. */
export function workedOnFields(left: AnyRecord, found: AnyRecord): string[] {
  const [had, has] = [left, found].map(spreadValues);
  return Object.keys({ ...had, ...has }).filter(
    (field) => !UNSEEN.includes(field) && !isSame(had![field], has![field]),
  );
}
