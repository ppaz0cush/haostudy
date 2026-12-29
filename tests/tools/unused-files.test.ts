import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  findUnusedFiles,
  findUnusedRecords,
  findUsedFiles,
} from '../../tools/stored/unused-files.ts';

let db: DatabaseSync;
const AT = '2026-10-01T10:00:00.000Z';

beforeEach(() => {
  db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  db.exec(readFileSync('server/migrations/0001_initial.sql', 'utf8'));
  addWorkspace('w', 'current');
  addWorkspace('kept', 'kept');
});

function insert(table: string, row: Record<string, SQLInputValue>): void {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
  ).run(...Object.values(row));
}

const addWorkspace = (id: string, status: string) =>
  insert('workspaces', {
    id,
    status,
    revision: 1,
    head: 'h',
    log_revision: 0,
    log_head: 'h',
    created_at: AT,
    kept_at: status === 'kept' ? AT : null,
  });
const addFile = (workspace: string, id: string, sha256: string) =>
  insert('attachments', {
    workspace_id: workspace,
    id,
    name: `${id}.png`,
    mime_type: 'image/png',
    size: 1,
    sha256,
    created_at: AT,
    revision: 0,
  });
const addDeleted = (table: string, id: string, before: object) =>
  insert('changes', {
    workspace_id: 'w',
    revision: 1,
    table_name: table,
    record_id: id,
    kind: 'delete',
    before: JSON.stringify({ id, ...before }),
    batch_id: 'batch',
    at: AT,
    actor: 'browser',
    data_version: 1,
  });
function addVersion(table: string, id: string, refersTo: string[], record: object = {}): void {
  const text = JSON.stringify({ id, ...record });
  insert('content_versions', {
    workspace_id: 'w',
    table_name: table,
    record_id: id,
    revision: 1,
    written_at: AT,
    written_by: 'browser',
    replaced_at: AT,
    record: gzipSync(text),
    size: text.length,
    refers_to: JSON.stringify(refersTo),
    data_version: 1,
  });
}
const addDocument = (workspace: string, id: string, url: string) =>
  insert('documents', {
    workspace_id: workspace,
    id,
    format: 'blocknote',
    format_version: 1,
    blocks: JSON.stringify([{ type: 'image', props: { url } }]),
    plain_text: '',
    created_at: AT,
    updated_at: AT,
    revision: 0,
    written_by: 'browser',
  });
const addDrawing = (id: string, content: object, preview: object | null) =>
  insert('drawings', {
    workspace_id: 'w',
    id,
    content: JSON.stringify(content),
    preview: preview && JSON.stringify(preview),
    conflicts: '[]',
    plain_text: '',
    created_at: AT,
    updated_at: AT,
    revision: 0,
    written_by: 'browser',
  });

const unusedIds = () => findUnusedRecords(db, 'w').map(({ id }) => id);

describe('files that nothing mentions', () => {
  it('are neither in texts and drawings, nor in earlier versions, nor in the trash', () => {
    for (const name of ['text', 'inside', 'picture', 'version', 'trash', 'nowhere', 'elsewhere']) {
      addFile('w', `att_${name}`, name);
    }
    addDocument('w', 'doc_1', 'attachment:att_text');
    addDrawing('drw_1', { files: { x: 'att_inside' } }, { attachmentId: 'att_picture' });
    addVersion('documents', 'doc_1', ['att_version']);
    addDeleted('concepts', 'cpt_1', { attachments: ['att_trash'] });
    // Neither its own deletion nor other data with the same id is a use.
    addDeleted('attachments', 'att_nowhere', { sha256: 'nowhere' });
    addDocument('kept', 'doc_1', 'attachment:att_elsewhere');
    expect(unusedIds()).toEqual(['att_elsewhere', 'att_nowhere']);
  });

  it('are used by whatever a later version of the app adds', () => {
    db.exec('CREATE TABLE portraits (workspace_id TEXT, id TEXT, file_id TEXT) STRICT');
    for (const id of ['att_1', 'att_2', 'att_3']) addFile('w', id, 'a');
    insert('portraits', { workspace_id: 'w', id: 'x', file_id: 'att_1' });
    insert('portraits', { workspace_id: 'kept', id: 'x', file_id: 'att_2' });
    insert('settings', { name: 'background', value: '{"file":"att_3"}', updated_at: AT });
    expect(unusedIds()).toEqual(['att_2']);
  });

  it('are left alone when their id has an unknown form', () => {
    addFile('w', 'picture 1', 'a');
    expect(unusedIds()).toEqual([]);
  });

  it('are not mentioned by a longer id', () => {
    addFile('w', 'att_1', 'a');
    addFile('w', 'att_12', 'b');
    addDocument('w', 'doc_1', 'attachment:att_12');
    expect(unusedIds()).toEqual(['att_1']);
  });
});

describe('files that something needs', () => {
  it('are those of the records, of data that was put aside and of deleted records', () => {
    addFile('w', 'att_1', 'a');
    addFile('kept', 'att_1', 'b');
    addDeleted('attachments', 'att_2', { sha256: 'c' });
    expect([...findUsedFiles(db).used].toSorted()).toEqual(['a', 'b', 'c']);
  });

  it('are not those of a record that goes, unless something else has the same content', () => {
    addFile('w', 'att_1', 'a');
    addFile('w', 'att_2', 'b');
    addFile('w', 'att_3', 'b');
    addFile('kept', 'att_1', 'c');
    expect([...findUsedFiles(db, new Set(['w att_1', 'w att_2'])).used].toSorted()).toEqual([
      'b',
      'c',
    ]);
  });

  it('are those that an earlier version shows, and nobody guesses when one cannot be found', () => {
    addFile('kept', 'att_9', 'z');
    addDeleted('attachments', 'att_2', { sha256: 'c' });
    addVersion('documents', 'doc_1', ['att_2', 'drw_1']);
    expect(findUsedFiles(db).unresolved).toEqual([]);
    addVersion('documents', 'doc_2', ['att_9']);
    expect(findUsedFiles(db).unresolved).toEqual(['att_9']);
  });

  it('are not the old pictures of drawings, which can be drawn again', () => {
    const preview = { attachmentId: 'att_picture', width: 1, height: 1, contentKey: 'k' };
    addVersion('drawings', 'drw_1', ['att_picture'], { preview });
    expect(findUsedFiles(db).unresolved).toEqual([]);
    addVersion('drawings', 'drw_2', ['att_inside', 'att_other'], { preview: null });
    expect(findUsedFiles(db).unresolved).toEqual(['att_inside', 'att_other']);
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
