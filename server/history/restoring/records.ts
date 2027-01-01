import { migrateRecord, TABLE_NAMES } from '@/contract';
import { namesOf, type Id, type TrashedEntity } from '@/domain';
import {
  readStates,
  selectAll,
  selectNeighbours,
  selectTrees,
  type State,
} from '../../shared/neighbours';
import { withNames } from '../../shared/names';
import { all, belongsTo, none, select, type Selection } from '../../shared/selection';
import { readEntryRecords } from '../trash';

/** What an entry of the trash can bring back, as the present version of the app knows it. */
export const readTrashed = async (
  db: D1Database,
  workspaceId: string,
  step: Id,
): Promise<TrashedEntity[]> =>
  (await readEntryRecords(db, workspaceId, step)).map(
    ({ table, id, kind, dataVersion, before }) =>
      ({
        collection: table,
        id,
        kind,
        value: migrateRecord(table, JSON.parse(before) as object, dataVersion),
      }) as TrashedEntity,
  );

const placeOf = ({ collection, id }: TrashedEntity) => ({ table: collection, id });

/** Everything that has to be loaded before these can return. */
export async function selectForReturn(
  db: D1Database,
  records: readonly TrashedEntity[],
): Promise<Selection[]> {
  const states = [
    ...records.map(({ collection, value }) => [collection, value] as State),
    // They can refer to other things by now, and have to keep that.
    ...(await readStates(db, records.filter(({ kind }) => kind === 'update').map(placeOf))),
  ];
  return [
    ...TABLE_NAMES.map(none),
    ...selectAll(records.map(placeOf)),
    ...selectNeighbours(states),
    ...selectTrees(records.map(({ collection }) => collection)),
    // A concept counts all of its results again when one of them returns.
    select(
      'practiceResults',
      belongsTo(
        records.flatMap((it) => (it.collection === 'practiceResults' ? it.value.conceptId : [])),
        'practice_results_by_concept',
      ),
    ),
    // Whether a value is a list depends on its field.
    all('fields'),
    // Others can have their names by now.
    withNames(
      records.flatMap((it) =>
        it.collection === 'concepts' && it.kind === 'delete' ? namesOf(it.value) : [],
      ),
      { numbered: true },
    ),
  ];
}
