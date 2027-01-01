import type { ActivityField, ActivityThing } from '@/contract';
import {
  isSame,
  linkFieldsOf,
  NO_DATES,
  ownFieldIn,
  spreadValues,
  type CollectionName,
  type Id,
} from '@/domain';
import { inShort } from './in-short';
import type { Ref } from './names';
import { SEARCH_LINKS } from './search-settings';
import { FOLLOWING } from './things';

type Fields = Readonly<Record<string, unknown>>;

/** A field that a job has changed. */
export interface Difference {
  name: string;
  from: unknown;
  to: unknown;
  /** What the ids in it are about. */
  target: Ref['table'] | undefined;
}

/** A list names so many. */
const NAMED = 10;

/**
 * What a job has changed in a record, from the first of its changes to the last. What somebody else has changed between two
 * of them is not part of it.
 */
export function differencesIn(
  collection: CollectionName | null,
  changes: readonly { before: Fields; after: Fields }[],
): Difference[] {
  const targets = new Map<string, Ref['table']>(
    collection ? linkFieldsOf(collection) : SEARCH_LINKS,
  );
  const found = new Map<string, Difference>();
  const targetOf = (name: string, value: unknown) =>
    ownFieldIn(name) !== null && Array.isArray(value) ? 'choices' : targets.get(name);
  for (const change of changes) {
    const [before, after] = [change.before, change.after].map(spreadValues) as [Fields, Fields];
    const setsDates = !isSame(before.datesSetAt, after.datesSetAt);
    for (const name of Object.keys({ ...before, ...after })) {
      if (isSame(before[name], after[name]) || FOLLOWING.includes(name)) continue;
      if (name in NO_DATES && (!setsDates || name === 'datesSetAt')) continue;
      const { from } = found.get(name) ?? { from: before[name] };
      found.set(name, {
        name,
        from,
        to: after[name],
        target: targetOf(name, before[name] ?? after[name]),
      });
    }
  }
  return [...found.values()].filter(({ from, to }) => !isSame(from, to)).map(onlyDifferent);
}

/** Of a list, what was taken out and what was added. */
function onlyDifferent({ from, to, ...rest }: Difference): Difference {
  if (!Array.isArray(from ?? to) || !Array.isArray(to ?? from)) return { ...rest, from, to };
  const [had, has] = [from ?? [], to ?? []] as [unknown[], unknown[]];
  const without = (list: unknown[], other: unknown[]) =>
    list.filter((item) => !other.some((it) => isSame(it, item)));
  return { ...rest, from: without(had, has), to: without(has, had) };
}

/** The records that are named in it. */
export const refsIn = ({ from, to, target }: Difference): Ref[] =>
  target
    ? [from, to].flatMap((ids) =>
        ([ids || []].flat() as Id[]).slice(0, NAMED).map((id) => ({ table: target, id })),
      )
    : [];

export function inWords(
  { name, from, to, target }: Difference,
  nameOf: (ref: Ref) => ActivityThing,
): ActivityField {
  const say = (value: unknown): string => {
    if (Array.isArray(value)) {
      const more = value.length - NAMED;
      return `${value.slice(0, NAMED).map(say).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
    }
    if (typeof value === 'boolean') return value ? 'yes' : 'no';
    if (typeof value === 'string') {
      return inShort(target && value ? nameOf({ table: target, id: value }).title : value);
    }
    if (typeof value !== 'object' || value === null) return String(value ?? '');
    // A setting, or something of a view.
    return inShort(JSON.stringify(value));
  };
  return { name, from: say(from), to: say(to), isList: Array.isArray(from) };
}
