import {
  afterDeletion,
  COLLECTION_NAMES,
  isSame,
  type CollectionName,
  type Collections,
  type Concept,
  type EntityChange,
  type Id,
  type ParentOf,
  type Topic,
} from '@/domain';
import type { TableName } from '@/contract';
import type { UnsavedChange } from './gateway/types';
import { presentLeads } from './leads';
import { persistence } from './persistence';
import { publish } from './publish';
import { revert } from './revert';

/** These can be part of others, and are deleted with them. */
const PARTS: readonly TableName[] = [
  'relationships',
  'choices',
  'folders',
  'tableViews',
  'practiceResults',
];

const isCollection = (table: TableName): boolean =>
  (COLLECTION_NAMES as readonly CollectionName[]).includes(table as CollectionName);

export const mentions = (record: object | undefined, ids: ReadonlySet<Id>): boolean =>
  Object.values(record ?? {}).some((value) =>
    Array.isArray(value) ? value.some((item) => ids.has(item as Id)) : ids.has(value as Id),
  );

const beforeDeletion = ({ last, base }: UnsavedChange): object | undefined => last ?? base;

const withoutLinks = <K extends CollectionName>(
  table: K,
  record: object,
  ids: ReadonlySet<Id>,
  parentOf: ParentOf,
) => afterDeletion(table, record as Collections[K], (_, id) => ids.has(id), parentOf);

/** To which the pages of these concepts lead, by links and by nodes. */
function conceptsOnPages(deletions: readonly UnsavedChange[]): Set<Id> {
  const { texts, drawings } = presentLeads();
  return new Set(
    deletions.flatMap((change) => {
      if (change.table !== 'concepts') return [];
      const { documentId } = beforeDeletion(change) as Concept;
      const text = texts.get(documentId ?? '');
      if (!text) return [];
      return [
        ...text.conceptIds,
        ...text.drawingIds.flatMap((id) => drawings.get(id)?.conceptIds ?? []),
      ];
    }),
  );
}

/**
 * A deletion also takes away what belongs to a record: the lines and results of a concept, or the table views of a folder. `overruled` are deletions that do not happen after all, because somebody has
 * edited the record since. This takes back what waits to be saved of the same deletion and belongs to these records, with the concepts on their pages:
 * these went along because they were only used there, and now a link or a node would lead nowhere.
 */
export function keepBelongings(overruled: readonly UnsavedChange[]): void {
  const steps = new Set(overruled.flatMap(({ step }) => step ?? []));
  if (steps.size === 0) return;
  const staying = new Set(overruled.map(({ id }) => id));
  const candidates = persistence.pending().filter(
    ({ table, step, value }) =>
      step &&
      isCollection(table) &&
      // Several deletions can take links from the same record, and it only names the last of them.
      (value || (steps.has(step) && (PARTS.includes(table) || table === 'concepts'))),
  );
  const onPages = conceptsOnPages(overruled);
  const isPart = (change: UnsavedChange): boolean =>
    change.table === 'concepts' && !change.value
      ? onPages.has(change.id)
      : mentions(beforeDeletion(change), staying);
  const belongings = new Set<UnsavedChange>();
  // Until nothing is added: folders can be in each other, and so can pages.
  for (let known = -1; known < belongings.size;) {
    known = belongings.size;
    for (const change of candidates) {
      if (belongings.has(change) || !isPart(change)) continue;
      belongings.add(change);
      if (change.value) continue;
      staying.add(change.id);
      for (const id of conceptsOnPages([change])) onPages.add(id);
    }
  }
  const topics = new Map(
    overruled.flatMap((change) =>
      change.table === 'topics' ? [[change.id, beforeDeletion(change) as Topic]] : [],
    ),
  );
  const parentOf = (id: Id) => topics.get(id)?.parentId;
  const changes = [...belongings].map((change) => {
    const { table: collection, id, value } = change;
    const before = beforeDeletion(change);
    // Only the links go back. What the user has written since then stays.
    const after = value
      ? withoutLinks(collection as CollectionName, before!, staying, parentOf)
      : undefined;
    return { collection, id, before, after } as EntityChange;
  });
  // Nobody else has seen the deletion. What has taken the name of one of them here gives way afterwards (`fitTogether`).
  publish(revert({ changes, keepsNames: true }).changes);
  for (const { table, id } of belongings) {
    const change = persistence.get(table, id);
    if (change && isSame(change.value, change.base)) persistence.drop(table, id);
  }
}
