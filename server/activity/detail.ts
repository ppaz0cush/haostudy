import { isContentTable, migrateRecord, type ActivityChange, type AiJobChanges } from '@/contract';
import type { Id } from '@/domain';
import { toPage, type PageRequest } from '../shared/pages';
import { differencesIn, inWords, refsIn } from './differences';
import { readJob } from './list';
import { nameThings, type Ref } from './names';
import type { Remainder } from './outline';
import { fieldsOfSetting } from './search-settings';
import { explainStays, mergeStays, refsOf } from './stays';
import { RANK, THINGS, type Did } from './things';

/** One page of what a job has done, with its notes. Those of other pages are not put together. */
const CHANGES = `
  WITH page AS MATERIALIZED (
    SELECT t.*, row_number() OVER (ORDER BY t.stays DESC, ${RANK}, t.first, t.id) AS place FROM (${THINGS}) t
    WHERE t.did IS NOT NULL ORDER BY place LIMIT ?3 OFFSET ?4)
  SELECT p."table", p.id, p.did, NOT p.open AND NOT p.stays AS isUndone, (
    SELECT json_group_array(json_object('before', json(n.before), 'after', json(n.after), 'version', n.data_version,
      'stayed', json(iif(n.undone = 2, n.stayed, NULL))) ORDER BY n.first_revision)
    FROM ai_changes n WHERE n.workspace_id = ?1 AND n.table_name = p."table" AND n.record_id = p.id AND n.job_id = p.job
  ) AS notes
  FROM page p ORDER BY p.place`;

interface Row extends Ref {
  did: Did;
  isUndone: number;
  notes: string;
}
interface StoredNote {
  before: unknown;
  after: unknown;
  version: number;
  stayed: Remainder | null;
}

export async function readJobChanges(
  db: D1Database,
  id: Id,
  { limit, offset }: PageRequest,
): Promise<AiJobChanges> {
  const { job, workspaceId } = await readJob(db, id);
  const { results } = await db
    .prepare(CHANGES)
    .bind(workspaceId, JSON.stringify([id]), limit, offset)
    .all<Row>();
  const changes = results.map(({ notes: text, isUndone, ...row }) => {
    const notes = JSON.parse(text) as StoredNote[];
    return {
      ...row,
      isUndone: isUndone === 1,
      versions: versionsOf(row, notes),
      differences: row.did === 'changed' ? differencesOf(row, notes) : [],
      stay: mergeStays(notes.flatMap(({ stayed }) => stayed ?? [])),
    };
  });
  const stays = changes.flatMap(({ stay }) => stay ?? []);
  const refs = [
    ...changes,
    ...changes.flatMap(({ differences }) => differences.flatMap(refsIn)),
    ...stays.flatMap(refsOf),
  ];
  const nameOf = await nameThings(db, workspaceId, refs);
  const explain = await explainStays(db, workspaceId, stays, nameOf);
  const items = changes.map(
    ({ did, isUndone, versions, differences, stay, ...ref }): ActivityChange => ({
      ...nameOf(ref),
      did,
      fields: differences.map((difference) => inWords(difference, nameOf)),
      versions,
      isUndone,
      stays: stay && explain(stay),
    }),
  );
  const total = [job.created, job.changed, job.deleted]
    .flatMap((counts) => Object.values(counts))
    .reduce((sum, number) => sum + number, 0);
  return { job, ...toPage(items, total, offset) };
}

const isContent = ({ table }: Ref): boolean => table !== 'settings' && isContentTable(table);

/** Of a text or drawing, the notes have the numbers of its versions. */
const versionsOf = (ref: Ref, notes: readonly StoredNote[]): ActivityChange['versions'] =>
  isContent(ref)
    ? { from: notes[0]!.before as number | null, to: notes.at(-1)!.after as number | null }
    : null;

function differencesOf({ table, id }: Ref, notes: readonly StoredNote[]) {
  if (table === 'documents' || table === 'drawings' || table === 'attachments') return [];
  if (table === 'settings') {
    return differencesIn(
      null,
      notes.map(({ before, after }) => fieldsOfSetting(id, before, after)),
    );
  }
  const records = notes.flatMap(({ before, after, version }) =>
    before && after
      ? [
          {
            before: { ...migrateRecord(table, before, version) },
            after: { ...migrateRecord(table, after, version) },
          },
        ]
      : [],
  );
  return differencesIn(table, records);
}
