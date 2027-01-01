import type { TableName, WireRecords } from '@/contract';
import type { Id } from '@/domain';
import { ApiError } from '../http/errors';
import { withNames } from './names';
import { requireRecord } from './references';
import { withIds, type Selection } from './selection';
import type { WorkingCopy } from './working-copy';

/** A change as `edit` takes it. Several can be put together into one that is saved as a whole. */
export interface Step<T> {
  load: readonly Selection[];
  change: (copy: WorkingCopy) => T;
}

/** A change of one record that has to exist, as `editRecord` takes it. */
export interface RecordStep<K extends TableName, T> {
  table: K;
  id: Id;
  load?: readonly Selection[];
  change: (copy: WorkingCopy, record: WireRecords[K]) => T;
}

/** `version` is the one that the caller has seen of this record, if he has said it. */
export const ofRecord = <K extends TableName, T>(
  { table, id, load = [], change }: RecordStep<K, T>,
  version?: string,
): Step<T> => ({
  load: [withIds(table, [id]), ...load],
  change: (copy) => {
    const record = requireRecord(copy, table, id);
    requireVersion(copy.found(table, id).version, version);
    return change(copy, record);
  },
});

/** For callers that send a version for each thing. Those that send one as a header get `requireExpected`. */
export function requireVersion(current: string, seen: string | undefined): void {
  if (seen === undefined || seen === current) return;
  throw new ApiError(
    'changed_meanwhile',
    // Without the current one: it could be sent back without looking at what has changed.
    `"${seen}" is not its current version, so nothing was saved: it was changed since you have read it, or this is the version of something else. Read it again, check whether your change still makes sense, and send the version that you get then`,
  );
}

/** All of them are saved, or none. */
export const together = <T>(steps: readonly Step<T>[]): Step<T[]> => ({
  load: withoutRepetition(steps.flatMap(({ load }) => load)),
  change: (copy) => steps.map(({ change }) => change(copy)),
});

/** Its errors say where it is in what was sent, see `within`. */
export function placed<T>(place: string, build: () => Step<T>): Step<T> {
  const { load, change } = within(place, build);
  return { load, change: (copy) => within(place, () => change(copy)) };
}

/**
 * Errors of the services name a field of a request: "body.title: …". An AI has sent a list instead, so it gets "concepts.3.title: …" when `place` is
 * "concepts.3", and "title: …" without a place.
 */
export function within<T>(place: string, act: () => T): T {
  try {
    return act();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const [, field] = /^body\.(.*)$/s.exec(error.message) ?? [];
    const parts = place ? [place, field === undefined ? ': ' : '.'] : [];
    throw new ApiError(error.code, [...parts, field ?? error.message].join(''), error.details);
  }
}

/** Fifty concepts in the same topic need it once, and one question to the database is faster than fifty. */
function withoutRepetition(selections: readonly Selection[]): Selection[] {
  const ids = new Map<TableName, Set<Id>>();
  const names: string[] = [];
  const others = new Map<string, Selection>();
  for (const selection of selections) {
    const { table, condition, rest } = selection;
    if (selection.ids) {
      const known = ids.get(table) ?? new Set();
      ids.set(table, known);
      for (const id of selection.ids) known.add(id);
    } else if (selection.names && table === 'concepts') names.push(...selection.names);
    else others.set(JSON.stringify([table, condition, rest]), selection);
  }
  return [
    ...[...ids].map(([table, known]) => withIds(table, [...known])),
    ...(names.length > 0 ? [withNames('concepts', names)] : []),
    ...others.values(),
  ];
}
