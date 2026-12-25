import {
  currentSchemaVersion,
  isContentTable,
  type ContentTable,
  type RecordChange,
  type WireRecords,
} from '@/contract';
import type { Id, IsoDateTime } from '@/domain';
import { readRecords } from '../records/read';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** During an editing session, a version is kept this often. */
const INTERVAL = 10 * MINUTE;
/** All versions of the last days are kept, then the last one of a day, and finally the last one of a month. */
const KEEP_ALL = 2 * DAY;
const KEEP_DAILY = 60 * DAY;

interface Existing {
  id: Id;
  revision: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  writtenBy: string;
  size: number;
  /** When the latest version that is kept was replaced. */
  keptAt: IsoDateTime | null;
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

/** The versions that are not needed any more, from their dates. */
export function versionsToDrop(
  versions: readonly { revision: number; replacedAt: IsoDateTime }[],
  now: number,
): number[] {
  const kept = new Set<string>();
  return versions
    .toSorted((a, b) => b.revision - a.revision)
    .filter(({ revision, replacedAt }) => {
      const age = now - Date.parse(replacedAt);
      const period =
        age < KEEP_ALL
          ? String(revision)
          : replacedAt.slice(0, age < KEEP_DAILY ? 'YYYY-MM-DD'.length : 'YYYY-MM'.length);
      if (kept.has(period)) return true;
      kept.add(period);
      return false;
    })
    .map(({ revision }) => revision);
}

const CONTENT = {
  documents: { table: 'documents', size: 'length(t.blocks)' },
  drawings: { table: 'drawings', size: 'length(t.content) + length(t.conflicts)' },
} as const satisfies Record<ContentTable, object>;

const sizeOf = (value: WireRecords[ContentTable]): number =>
  'blocks' in value ? value.blocks.length : value.content.length + value.conflicts.length;

/** Statements that keep the present content of documents and drawings which are about to be replaced. */
export async function keepVersions(
  db: D1Database,
  workspaceId: string,
  changes: readonly RecordChange[],
  { at, actor }: { at: IsoDateTime; actor: string },
): Promise<D1PreparedStatement[]> {
  const now = Date.parse(at);
  const statements: D1PreparedStatement[] = [];
  for (const [table, group] of Map.groupBy(changes, (change) => change.table)) {
    if (!isContentTable(table)) continue;
    const next = new Map(group.map((change) => [change.id, change]));
    const { results } = await db
      .prepare(
        `SELECT t.id, t.revision, t.created_at AS createdAt, t.updated_at AS updatedAt,
           t.written_by AS writtenBy, ${CONTENT[table].size} AS size,
           (SELECT max(v.replaced_at) FROM content_versions v
            WHERE v.workspace_id = ?1 AND v.table_name = ?3 AND v.record_id = t.id) AS keptAt
         FROM ${CONTENT[table].table} t
         WHERE t.workspace_id = ?1 AND t.id IN (SELECT value FROM json_each(?2))`,
      )
      .bind(workspaceId, JSON.stringify([...next.keys()]), table)
      .all<Existing>();
    const worthKeeping = results.filter((existing) => {
      const { value, keepsVersion } = next.get(existing.id)!;
      const size = value ? sizeOf(value as WireRecords[ContentTable]) : 0;
      return keepsVersion || isWorthKeeping(existing, { at: now, actor, size });
    });
    if (worthKeeping.length === 0) continue;
    const contents = await readRecords(
      db,
      workspaceId,
      table,
      worthKeeping.map(({ id }) => id),
    );
    for (const { id, revision, record } of contents) {
      const existing = worthKeeping.find((candidate) => candidate.id === id)!;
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
        ...(await thinOut(db, workspaceId, table, id, now)),
      );
    }
  }
  return statements;
}

async function thinOut(
  db: D1Database,
  workspaceId: string,
  table: ContentTable,
  id: Id,
  now: number,
): Promise<D1PreparedStatement[]> {
  const { results } = await db
    .prepare(
      `SELECT revision, replaced_at AS replacedAt FROM content_versions
       WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3`,
    )
    .bind(workspaceId, table, id)
    .all<{ revision: number; replacedAt: IsoDateTime }>();
  const outdated = versionsToDrop(results, now);
  if (outdated.length === 0) return [];
  return [
    db
      .prepare(
        `DELETE FROM content_versions WHERE workspace_id = ?1 AND table_name = ?2 AND record_id = ?3
         AND revision IN (SELECT value FROM json_each(?4))`,
      )
      .bind(workspaceId, table, id, JSON.stringify(outdated)),
  ];
}

/** The files and drawings that a text of any format mentions. */
const idsOfContentIn = (text: string): Id[] => [
  ...new Set(text.match(/\b(?:att|drw)_[\w-]+/g) ?? []),
];

const compress = (text: string): Promise<ArrayBuffer> =>
  new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();

/** D1 returns binary data as a list of numbers. */
export const decompress = (content: ArrayBuffer | readonly number[]): Promise<string> =>
  new Response(
    new Blob([new Uint8Array(content)]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).text();
