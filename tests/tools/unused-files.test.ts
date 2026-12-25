import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { findUnusedFiles, findUsedFiles } from '../../tools/stored/unused-files.ts';

let db: DatabaseSync;
const AT = '2026-10-01T10:00:00.000Z';

beforeEach(() => {
  db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  db.exec(readFileSync('server/migrations/0001_initial.sql', 'utf8'));
});

const addFile = (workspace: string, id: string, sha256: string) =>
  db
    .prepare("INSERT INTO attachments VALUES (?, ?, 'x', 'image/png', 1, ?, ?, 0)")
    .run(workspace, id, sha256, AT);
const addDeleted = (id: string, sha256: string) =>
  db
    .prepare(
      "INSERT INTO changes VALUES ('w', 1, 'attachments', ?, 'delete', ?, 'batch', ?, 'browser')",
    )
    .run(id, JSON.stringify({ id, sha256 }), AT);
const addVersion = (documentId: string, refersTo: string[]) =>
  db
    .prepare(
      "INSERT INTO content_versions VALUES ('w', 'documents', ?, 1, ?, 'browser', ?, X'00', 1, ?)",
    )
    .run(documentId, AT, AT, JSON.stringify(refersTo));

describe('files that something needs', () => {
  it('are those of the records, of data that was put aside and of deleted records', () => {
    addFile('w', 'att_1', 'a');
    addFile('kept', 'att_1', 'b');
    addDeleted('att_2', 'c');
    expect([...findUsedFiles(db).used].toSorted()).toEqual(['a', 'b', 'c']);
  });

  it('are those that an earlier version shows, and nobody guesses when one cannot be found', () => {
    addFile('kept', 'att_9', 'z');
    addDeleted('att_2', 'c');
    addVersion('doc_1', ['att_2', 'drw_1']);
    expect(findUsedFiles(db).unresolved).toEqual([]);
    addVersion('doc_2', ['att_9']);
    expect(findUsedFiles(db).unresolved).toEqual(['att_9']);
  });
});

describe('files that can be deleted', () => {
  const now = Date.parse('2026-12-25T10:00:00.000Z');
  const daysAgo = (days: number) => new Date(now - days * 86_400_000);
  const file = (sha256: string, storedAt: Date | null) => ({ sha256, size: 1, storedAt });

  it('are not used and older than 30 days', () => {
    const files = [
      file('used', daysAgo(100)),
      file('new', daysAgo(29)),
      file('old', daysAgo(31)),
      file('unknown', null),
    ];
    expect(findUnusedFiles(files, new Set(['used']), now).map(({ sha256 }) => sha256)).toEqual([
      'old',
    ]);
  });
});
