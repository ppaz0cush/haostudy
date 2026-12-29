import {
  migrateRecord,
  type ContentTable,
  type ContentVersion,
  type ContentVersions,
  type PastRecord,
  type WireRecords,
} from '@/contract';
import type { CollectionName, Id } from '@/domain';
import { ApiError } from '../http/errors';
import { SQL } from '../records/statements';
import { decompress } from './versions';

const STATES_PER_PAGE = 100;

/** The states of a text or drawing that are kept, without their content. */
export async function readVersions(
  db: D1Database,
  workspaceId: string,
  table: ContentTable,
  id: Id,
): Promise<ContentVersions> {
  const [current, earlier] = await db.batch<ContentVersion>([
    db
      .prepare(
        `SELECT t.revision, t.updated_at AS writtenAt, t.written_by AS writtenBy, length(${SQL[table].record}) AS size
         FROM ${table} t WHERE t.workspace_id = ?1 AND t.id = ?2`,
      )
      .bind(workspaceId, id),
    db
      .prepare(
        `SELECT revision, written_at AS writtenAt, written_by AS writtenBy, size FROM content_versions
         WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3 ORDER BY revision DESC`,
      )
      .bind(workspaceId, table, id),
  ]);
  const versions = {
    current: current?.results[0] ?? null,
    earlier: earlier?.results ?? [],
  };
  return table === 'drawings' ? withoutPictures(versions) : versions;
}

/**
 * A drawing is saved once more when a browser has made its picture. That is no version of its own, and does not say who
 * has drawn it.
 */
function withoutPictures({ current, earlier }: ContentVersions): ContentVersions {
  const states = current ? [current, ...earlier] : earlier;
  const drawn = [...Map.groupBy(states, ({ writtenAt }) => writtenAt).values()].map((same) => ({
    ...same[0]!,
    writtenBy: same.at(-1)!.writtenBy,
  }));
  return current ? { current: drawn[0]!, earlier: drawn.slice(1) } : { current, earlier: drawn };
}

export async function readVersion(
  db: D1Database,
  workspaceId: string,
  table: ContentTable,
  id: Id,
  revision: number,
): Promise<string> {
  const version = await db
    .prepare(
      `SELECT record, data_version AS dataVersion FROM content_versions
       WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3 AND revision = ?4`,
    )
    .bind(workspaceId, table, id, revision)
    .first<{ record: number[] | string; dataVersion: number }>();
  if (!version) throw new ApiError('not_found', 'This version is no longer kept');
  return `{"dataVersion":${version.dataVersion},"value":${await decompress(version.record)}}`;
}

/** The record of a version, as it would be written down today. */
export async function readEarlier<K extends ContentTable>(
  db: D1Database,
  workspaceId: string,
  table: K,
  id: Id,
  revision: number,
): Promise<WireRecords[K]> {
  const { value, dataVersion } = JSON.parse(
    await readVersion(db, workspaceId, table, id, revision),
  ) as PastRecord;
  return migrateRecord(table, value, dataVersion) as WireRecords[K];
}

interface StateRow {
  revision: number;
  kind: string;
  at: string;
  actor: string;
  dataVersion: number;
  before: string;
}

/** How a record was before each of its changes, latest first, with edits that were overruled. */
export async function readHistory(
  db: D1Database,
  workspaceId: string,
  table: CollectionName,
  id: Id,
  before: number = Number.MAX_SAFE_INTEGER,
): Promise<string> {
  // An edit that was overruled has the same revision as the change that did it. Pages never separate them.
  const { results } = await db
    .prepare(
      `WITH states AS (SELECT revision, kind, at, actor, data_version, before FROM changes INDEXED BY changes_by_record
         WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3 AND before IS NOT NULL AND revision < ?4)
       SELECT revision, kind, at, actor, data_version AS dataVersion, before FROM states
       WHERE revision >= coalesce((SELECT revision FROM states ORDER BY revision DESC LIMIT 1 OFFSET ${STATES_PER_PAGE - 1}), 0)
       ORDER BY revision DESC, kind`,
    )
    .bind(workspaceId, table, id, before)
    .all<StateRow>();
  const states = results.map(
    ({ before: value, ...state }) => `${JSON.stringify(state).slice(0, -1)},"value":${value}}`,
  );
  const next = results.length >= STATES_PER_PAGE ? results.at(-1)!.revision : null;
  return `{"states":[${states.join(',')}],"next":${next}}`;
}
