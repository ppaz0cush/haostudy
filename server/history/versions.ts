import {
  currentSchemaVersion,
  isContentTable,
  type ContentTable,
  type RecordChange,
  type WireRecords,
} from '@/contract';
import type { Id, IsoDateTime } from '@/domain';
import { readRecords } from '../records/read';
import { SQL } from '../records/statements';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** During an editing session, a version is kept this often. */
const INTERVAL = 10 * MINUTE;
/**
 * Everything that was replaced in the last days is kept. Of what is older, a text stays as it was at the end of each day,
 * and finally of each month: the last one from everybody who has written then. What counts is when it was written, not
 * when it was replaced. Otherwise, going on with a finished text for an hour would push it out in favor of a draft.
 */
const KEEP_ALL = 2 * DAY;
const KEEP_DAILY = 60 * DAY;
/**
 * So many characters are compressed in one request, which takes about 2 of the 10 ms that it has. What is longer is
 * copied by the database as it is.
 */
const MAX_COMPRESSED = 150_000;

interface Existing {
  id: Id;
  revision: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  writtenBy: string;
  size: number;
  /** When the latest version that is kept was replaced. */
  keptAt: IsoDateTime | null;
  /** The job of an AI, or taking it back, that has left it like this. */
  notedFor: Id | null;
}

/**
 * Whether content is worth keeping when it is about to be replaced. It is before an editing session, every now
 * and then during one, before somebody else writes, and when much of it disappears.
 */
export function isWorthKeeping(
  existing: Pick<Existing, 'createdAt' | 'writtenBy' | 'size' | 'keptAt'>,
  next: { at: number; actor: string; size: number },
): boolean {
  const elapsed = next.at - Date.parse(existing.keptAt ?? existing.createdAt);
  // The clocks of the server and of the browser that wrote the date can differ.
  const isDue = elapsed >= INTERVAL || elapsed < -INTERVAL;
  return isDue || existing.writtenBy !== next.actor || next.size < existing.size / 2;
}

interface VersionDates {
  revision: number;
  writtenAt: IsoDateTime;
  writtenBy: string;
  replacedAt: IsoDateTime;
}

/** The versions that are not needed any more. */
export function versionsToDrop(versions: readonly VersionDates[], now: number): number[] {
  const kept = new Set<string>();
  return versions
    .toSorted((a, b) => b.revision - a.revision)
    .filter(({ writtenAt, writtenBy, replacedAt }) => {
      const age = now - Date.parse(replacedAt);
      const day = `${writtenAt.slice(0, 'YYYY-MM-DD'.length)} ${writtenBy}`;
      const month = `${writtenAt.slice(0, 'YYYY-MM'.length)} ${writtenBy}`;
      if (age >= KEEP_ALL && kept.has(age < KEEP_DAILY ? day : month)) return true;
      kept.add(day).add(month);
      return false;
    })
    .map(({ revision }) => revision);
}

/** How long the content of the text or drawing in the row `t` is, in characters. */
export const CONTENT_SIZE: Readonly<Record<ContentTable, string>> = {
  documents: 'length(t.blocks)',
  drawings: 'length(t.content) + length(t.conflicts)',
};

const sizeOf = (value: WireRecords[ContentTable]): number =>
  'blocks' in value ? value.blocks.length : value.content.length + value.conflicts.length;

/**
 * Statements that keep the present content of documents and drawings which are about to be replaced. Undoing a `job` needs
 * them as they were before it and after it. What it writes in between is an editing session like any other, otherwise a long
 * text in which an AI writes line by line would fill the database.
 */
export async function keepVersions(
  db: D1Database,
  workspaceId: string,
  changes: readonly RecordChange[],
  { at, actor, job }: { at: IsoDateTime; actor: string; job: Id | null },
): Promise<D1PreparedStatement[]> {
  const now = Date.parse(at);
  const statements: D1PreparedStatement[] = [];
  let left = MAX_COMPRESSED;
  for (const [table, group] of Map.groupBy(changes, (change) => change.table)) {
    if (!isContentTable(table)) continue;
    const next = new Map(group.map((change) => [change.id, change]));
    const { results } = await db
      .prepare(
        `SELECT t.id, t.revision, t.created_at AS createdAt, t.updated_at AS updatedAt,
           t.written_by AS writtenBy, ${CONTENT_SIZE[table]} AS size,
           (SELECT max(v.replaced_at) FROM content_versions v
            WHERE v.workspace_id = ?1 AND v.table_name = ?3 AND v.record_id = t.id) AS keptAt,
           (SELECT n.job_id FROM ai_changes n WHERE n.workspace_id = ?1 AND n.table_name = ?3
            AND n.record_id = t.id AND n.after = t.revision) AS notedFor
         FROM ${table} t
         WHERE t.workspace_id = ?1 AND t.id IN (SELECT value FROM json_each(?2))`,
      )
      .bind(workspaceId, JSON.stringify([...next.keys()]), table)
      .all<Existing>();
    const worthKeeping = results.filter((existing) => {
      const { value, keepsVersion } = next.get(existing.id)!;
      const size = value ? sizeOf(value as WireRecords[ContentTable]) : 0;
      const { notedFor } = existing;
      const isNeeded = notedFor ? notedFor !== job : keepsVersion;
      return isNeeded || isWorthKeeping(existing, { at: now, actor, size });
    });
    const short = worthKeeping.filter(({ size }) => (left -= size) >= 0);
    const contents =
      short.length === 0
        ? []
        : await readRecords(
            db,
            workspaceId,
            table,
            short.map(({ id }) => id),
          );
    for (const existing of worthKeeping) {
      const { id } = existing;
      const content = contents.find((candidate) => candidate.id === id);
      if (!content) {
        statements.push(copyVersion(db, workspaceId, table, id, at));
        continue;
      }
      const { revision, record } = content;
      statements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO content_versions
               (workspace_id, table_name, record_id, revision, written_at, written_by, replaced_at, size, refers_to, data_version, record)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
          )
          .bind(
            workspaceId,
            table,
            id,
            revision,
            existing.updatedAt,
            existing.writtenBy,
            at,
            record.length,
            JSON.stringify(idsOfContentIn(record)),
            currentSchemaVersion(),
            await compress(record),
          ),
      );
    }
    const kept = worthKeeping.map(({ id }) => id);
    statements.push(...(await thinOut(db, workspaceId, table, kept, now)));
  }
  return statements;
}

const copyVersion = (
  db: D1Database,
  workspaceId: string,
  table: ContentTable,
  id: Id,
  at: IsoDateTime,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT OR IGNORE INTO content_versions
         (workspace_id, table_name, record_id, revision, written_at, written_by, replaced_at, size, refers_to, data_version, record)
       SELECT ?1, ?2, v.id, v.revision, v.updated_at, v.written_by, ?4, length(v.record),
         (SELECT json_group_array(id) FROM (
            SELECT id FROM attachments WHERE workspace_id = ?1 UNION ALL SELECT id FROM drawings WHERE workspace_id = ?1
          ) WHERE instr(v.record, id) > 0), ?5, v.record
       FROM (SELECT t.*, ${SQL[table].record} AS record FROM ${table} t
             WHERE t.workspace_id = ?1 AND t.id = ?3) v`,
    )
    .bind(workspaceId, table, id, at, currentSchemaVersion());

/** What an AI has done to a text can only be taken back with the versions `v` before and after it. */
const IS_NOTED = `SELECT 1 FROM ai_changes n WHERE n.workspace_id = v.workspace_id AND n.table_name = v.table_name
  AND n.record_id = v.record_id AND v.revision IN (n.before, n.after)`;

async function thinOut(
  db: D1Database,
  workspaceId: string,
  table: ContentTable,
  ids: readonly Id[],
  now: number,
): Promise<D1PreparedStatement[]> {
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT v.record_id AS id, v.revision, v.written_at AS writtenAt, v.written_by AS writtenBy, v.replaced_at AS replacedAt
       FROM json_each(?3) r CROSS JOIN content_versions v ON v.workspace_id = ?1 AND v.table_name = ?2 AND v.record_id = r.value
       WHERE NOT EXISTS (${IS_NOTED})`,
    )
    .bind(workspaceId, table, JSON.stringify(ids))
    .all<VersionDates & { id: Id }>();
  return [...Map.groupBy(results, ({ id }) => id)].flatMap(([id, versions]) => {
    const outdated = versionsToDrop(versions, now);
    if (outdated.length === 0) return [];
    return db
      .prepare(
        `DELETE FROM content_versions WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3
         AND revision IN (SELECT value FROM json_each(?4))`,
      )
      .bind(workspaceId, table, id, JSON.stringify(outdated));
  });
}

/** The files and drawings that a text of any format mentions. */
const idsOfContentIn = (text: string): Id[] => [
  ...new Set(text.match(/\b(?:att|drw)_[\w-]+/g) ?? []),
];

const compress = (text: string): Promise<ArrayBuffer> =>
  new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();

/** The record of a version as JSON. Long ones are not compressed. D1 returns binary data as a list of numbers. */
export const decompress = async (
  content: ArrayBuffer | readonly number[] | string,
): Promise<string> =>
  typeof content === 'string'
    ? content
    : new Response(
        new Blob([new Uint8Array(content)]).stream().pipeThrough(new DecompressionStream('gzip')),
      ).text();
