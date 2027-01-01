import type { Id } from '../entities';
import { idsIn, linkFieldsOf } from '../references';
import type { CollectionName, Tx } from '../transaction';

/** They cannot be without what they belong to. */
export const PARTS = ['choices', 'tableViews', 'practiceResults'] as const;

/** The properties that name what a record cannot exist without. A line can get another kind, but no other ends. */
export function ownerFieldsOf(
  collection: CollectionName,
): [field: string, owner: CollectionName][] {
  const fields = linkFieldsOf(collection);
  if (collection === 'relationships') return fields.filter(([, owner]) => owner === 'concepts');
  return (PARTS as readonly CollectionName[]).includes(collection) ? fields : [];
}

/** What a record cannot exist without, as far as it is gone. */
export const missingOwnersOf = (
  now: Pick<Tx, 'get'>,
  collection: CollectionName,
  record: object,
): { collection: CollectionName; id: Id }[] =>
  ownerFieldsOf(collection).flatMap(([field, owner]) =>
    idsIn(record, field).flatMap((id) => (now.get(owner, id) ? [] : { collection: owner, id })),
  );
