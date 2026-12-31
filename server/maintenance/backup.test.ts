import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { createClient, createKey, signedInClient, type Client } from '../testing/client';
import { startWorkspace } from '../testing/database';
import { NOT_COPIED_TABLES, type TablePage } from './tables';

let client: Client;
let id: string;

beforeEach(async () => {
  ({ id } = await startWorkspace());
  client = createClient({ key: await createKey(await signedInClient(), 'Backup') });
});

const page = (table: string, query = '') =>
  client.ask<TablePage>('GET', `/backup/tables/${table}${query}`);

it('gives a program with a key every table, page by page, as it is stored', async () => {
  const text = 'It’s 🙂 "quoted"\\n\n\ttwice\0 ';
  const values = [
    ['a', 1, new Uint8Array([0, 200, 255])],
    ['a', 2, text],
    ['b', 1, '{"json":"stays text"}'],
  ] as const;
  await env.DB.batch(
    values.map(([record, revision, content]) =>
      env.DB.prepare(
        `INSERT INTO content_versions (workspace_id, table_name, record_id, revision, written_at, written_by, replaced_at, record, size, refers_to, data_version)
         VALUES (?1, 'documents', ?2, ?3, '2026', 'x', '2026', ?4, 1, '[]', 1)`,
      ).bind(id, record, revision, content),
    ),
  );
  const first = await page('content_versions', '?limit=2');
  const next = encodeURIComponent(JSON.stringify(first.next));
  const second = await page('content_versions', `?limit=2&after=${next}`);
  const place = first.columns.indexOf('record');
  expect([...first.rows, ...second.rows].map((row) => row[place])).toEqual([
    [0, 200, 255],
    text,
    '{"json":"stays text"}',
  ]);
  expect(second.next).toBeNull();
});

/** What the user has written, its history, and how the database was made. A key may read all of it. */
const GIVEN = [
  'd1_migrations',
  'workspaces',
  'files',
  'files_total',
  'attachments',
  'drawings',
  'documents',
  'topics',
  'concepts',
  'concept_topics',
  'concept_references',
  'topic_fundamentals',
  'relationship_types',
  'relationships',
  'boards',
  'board_topics',
  'board_hidden_relationships',
  'board_nodes',
  'questions',
  'question_topics',
  'question_concepts',
  'question_reviews',
  'saved_views',
  'changes',
  'content_versions',
  'settings',
  'templates',
  'question_references',
  'attempts',
  'subpages',
  'concept_subpages',
  'question_subpages',
  'board_subpages',
  'saved_view_subpages',
  'ai_jobs',
  'ai_changes',
  'board_frames',
  'board_drawings',
  // Everybody can open these pages, but only the list says which there are. A backup without them would lose them.
  'render_pages',
  'template_topics',
];

it('gives no table away that nobody has thought of', async () => {
  const { results } = await env.DB.prepare(
    `SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*'`,
  ).all<{ name: string }>();
  expect(
    results.map(({ name }) => name).filter((name) => !NOT_COPIED_TABLES.includes(name)),
    'A key and every AI with a key can read each table that is not in NOT_COPIED_TABLES (tables.ts). Put a new one there if it says who may use the app, otherwise here',
  ).toEqual(GIVEN);
});

it('gives the SQL that creates the same database', async () => {
  const { statements } = await client.ask<{ statements: string[] }>('GET', '/backup/schema');
  expect(statements[0]).toContain('d1_migrations');
  expect(statements.join('\n')).toContain('CREATE UNIQUE INDEX workspaces_only_one_is_current');
  expect(statements.join('\n')).not.toMatch(/_cf_|sqlite_/);
});

it.each([
  'sessions',
  'credentials',
  // SQLite takes this for the same table.
  'Credentials',
  'failed_sign_ins',
  'remembered_answers',
  'x"; DROP TABLE settings; --',
])('never gives away %s', async (table) => {
  const { error } = await page(encodeURIComponent(table));
  expect(error?.code).toBe('not_found');
});

it.each(['?after=x', '?after={}', '?after=["one"]', '?limit=0'])('refuses %s', async (query) => {
  const { error } = await page('content_versions', query);
  expect(error?.code).toBe('bad_request');
});

it('gives the content of a file, never as a page', async () => {
  await env.FILES.put(`files/${'a'.repeat(64)}`, '<script>');
  const response = await client.send('GET', `/backup/files/${'a'.repeat(64)}`);
  expect(await response.text()).toBe('<script>');
  expect(response.headers.get('Content-Disposition')).toBe('attachment');
  expect((await client.send('GET', `/backup/files/${'b'.repeat(64)}`)).status).toBe(404);
  // The storage would fail with a name as long as this one.
  expect((await client.send('GET', `/backup/files/${'x'.repeat(2000)}`)).status).toBe(400);
});

it('gives nothing to anybody else', async () => {
  const stranger = createClient();
  for (const path of ['schema', 'tables/documents', `files/${'a'.repeat(64)}`]) {
    expect((await stranger.send('GET', `/backup/${path}`)).status).toBe(401);
  }
});
