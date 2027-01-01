import { migrateRecord, TABLE_NAMES } from '@/contract';
import {
  contentFieldsOf,
  fitRestored,
  gatherValues,
  idsIn,
  isSame,
  listsOf,
  nowIso,
  ownFieldIn,
  spreadValues,
  SUMMARY,
  type CollectionName,
  type Id,
} from '@/domain';
import { ONLY_HIS } from '../../concepts/schema';
import { ApiError } from '../../http/errors';
import { edit, requireExpected, type Editor } from '../../shared/edit';
import { changeDates } from '../../shared/fields';
import { requireFreeName, withNames } from '../../shared/names';
import { readStates, selectNeighbours, selectTrees, type State } from '../../shared/neighbours';
import { NAMES } from '../../shared/references';
import { none, withIds } from '../../shared/selection';
import { requireVersion } from '../../shared/steps';
import type { WorkingCopy } from '../../shared/working-copy';
import { findCurrentWorkspace } from '../../workspaces/workspaces';
import type { EarlierValues, RestoredValues } from './schema';

type Values = Readonly<Record<string, unknown>>;

/** They follow from something else, or say what the record is and never change. */
const FIXED = [
  'id',
  'updatedAt',
  'datesSetAt',
  // Each field of the user has a name of its own instead.
  'values',
  ...SUMMARY,
];
const FIXED_IN: { [K in CollectionName]?: readonly string[] } = {
  fields: ['holds', 'isMultiple'],
  choices: ['fieldId'],
};

/** Gives some fields the values that they had before a change. `seen` is the present version that the caller has read. */
export const restoreValues = (
  editor: Editor,
  id: Id,
  { revision, fields, overruled }: EarlierValues,
  seen?: string,
): Promise<RestoredValues> =>
  edit(editor, async () => {
    const workspace = await findCurrentWorkspace(editor.db);
    const states = workspace ? await readStatesBefore(editor.db, workspace.id, id, revision) : [];
    const table = states[0]?.table ?? 'concepts';
    requireNotHis(table, fields);
    const present = await readStates(editor.db, [{ table, id }]);
    return {
      since: workspace ?? undefined,
      load: [
        ...TABLE_NAMES.map(none),
        withIds(table, [id]),
        ...selectNeighbours([...states.map(({ state }) => state), ...present]),
        ...selectTrees([table]),
        ...(table === 'concepts'
          ? [withNames(states.flatMap(({ earlier }) => namesIn(earlier, fields)))]
          : []),
      ],
      change: (copy) => {
        const { earlier } = choose(states, overruled, `"${id}" with the revision ${revision}`);
        const now = copy.get(table, id);
        if (!now) {
          throw new ApiError(
            'inconsistent',
            `This ${NAMES[table]} is deleted. First restore it from the trash`,
          );
        }
        requireExpected(editor, copy.found(table, id).version);
        requireVersion(copy.found(table, id).version, seen);
        // A program can be asked for another name.
        if (table === 'concepts') {
          const own = copy.get('concepts', id);
          for (const name of namesIn(earlier, fields)) {
            requireFreeName(copy, name, { own, place: 'fields' });
          }
        }
        const missing = putBack(copy, { table, id }, earlier, [...new Set(fields)]);
        return { type: NAMES[table], id, version: copy.found(table, id).version, missing };
      },
    };
  });

/** What a concept would be called again with these fields. */
const namesIn = (earlier: Values, fields: readonly string[]): string[] => [
  ...(fields.includes('title') ? [String(earlier.title)] : []),
  ...(fields.includes('otherNames') ? (earlier.otherNames as string[]) : []),
];

interface StateBefore {
  table: CollectionName;
  isOverruled: boolean;
  earlier: Values;
  state: State;
}

async function readStatesBefore(
  db: D1Database,
  workspaceId: string,
  id: Id,
  revision: number,
): Promise<StateBefore[]> {
  const { results } = await db
    .prepare(
      `SELECT table_name AS "table", kind, data_version AS dataVersion, before FROM changes
       WHERE workspace_id = ?1 AND revision = ?2 AND record_id = ?3 AND before IS NOT NULL`,
    )
    .bind(workspaceId, revision, id)
    .all<{ table: CollectionName; kind: string; dataVersion: number; before: string }>();
  return results.map(({ table, kind, dataVersion, before }) => {
    const record = migrateRecord(table, JSON.parse(before) as object, dataVersion);
    return {
      table,
      isOverruled: kind === 'lost',
      earlier: record as unknown as Values,
      state: [table, record] as State,
    };
  });
}

function choose(
  states: readonly StateBefore[],
  overruled: boolean | undefined,
  name: string,
): StateBefore {
  if (states.length > 1 && overruled === undefined) {
    throw new ApiError(
      'bad_request',
      'overruled: is needed, because two edits have this revision: true for the values of the one that was overruled, false for those before the one that is in effect',
    );
  }
  const chosen = states.find((it) => overruled === undefined || it.isOverruled === overruled);
  if (!chosen) {
    throw new ApiError(
      'not_found',
      `revision: the history has no change of ${name}. It lists all that are known`,
    );
  }
  return chosen;
}

/** Programs ask for this, never the app. So what only the user changes does not come back this way either. */
function requireNotHis(table: CollectionName, fields: readonly string[]): void {
  // Somebody may ask for a field called "constructor".
  const his = table === 'concepts' && fields.find((field) => Object.hasOwn(ONLY_HIS, field));
  const because = HIS[table] ?? (his && ONLY_HIS[his]);
  if (because) throw new ApiError('refused', because);
}
const LINES = 'Only the user makes and changes lines between concepts, in the app';
const HIS: { [K in CollectionName]?: string } = {
  relationships: LINES,
  relationshipTypes: LINES,
  practiceResults: 'Past practice can be read, but only the user can change it',
};

/** Returns the ids that could not come back. */
function putBack(
  copy: WorkingCopy,
  { table, id }: { table: CollectionName; id: Id },
  before: Values,
  fields: readonly string[],
): Id[] {
  const earlier = spreadValues(before);
  const fixed = [...FIXED, ...contentFieldsOf(table), ...(FIXED_IN[table] ?? [])];
  // A field of the user that was empty then is not in it.
  const isKnown = (field: string) =>
    field in earlier || ('values' in before && ownFieldIn(field) !== null);
  const unknown = fields.find((field) => !isKnown(field) || fixed.includes(field));
  if (unknown !== undefined) {
    throw new ApiError(
      'bad_request',
      `fields: "${unknown}" is no field of this ${NAMES[table]} that can be restored. Its history has the names. A text has versions instead`,
    );
  }
  const wanted = Object.fromEntries(fields.map((field) => [field, earlier[field]]));
  if (isSame(wanted, pick(copy.get(table, id), fields))) {
    throw new ApiError('bad_request', 'Nothing was changed, because this is how it is now');
  }

  const { createdAt, ...others } = wanted;
  if (Object.keys(others).length > 0) {
    const updatedAt = nowIso();
    copy.update(table, id, {
      ...gatherValues(copy.get(table, id)!, others),
      updatedAt,
    });
    fitRestored(copy, copy.before, [{ collection: table, id }]);
  }
  const lists = listsOf(table).map(([field]) => field);
  const fitted = pick(copy.get(table, id), fields);
  const missingIn = (field: string) => {
    const present = idsIn(fitted, field);
    return idsIn(earlier, field).filter((other) => !present.includes(other));
  };
  const refused = Object.keys(others).find((field) =>
    lists.includes(field)
      ? idsIn(fitted, field).length === 0 && missingIn(field).length > 0
      : !isSame(fitted[field], earlier[field]),
  );
  if (refused !== undefined) {
    throw new ApiError(
      'inconsistent',
      `fields: "${refused}" cannot have its earlier value. What it led to does not exist any more and may be in the trash, or something else has taken its place`,
    );
  }
  if (createdAt && table === 'concepts') {
    changeDates(copy, table, id, { createdAt: createdAt as string });
  }
  return lists.filter((field) => fields.includes(field)).flatMap(missingIn);
}

const pick = (record: object | undefined, fields: readonly string[]): Values =>
  Object.fromEntries(fields.map((field) => [field, spreadValues(record ?? {})[field]]));
