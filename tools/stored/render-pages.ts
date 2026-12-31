import type { DatabaseSync } from 'node:sqlite';
import { hasTable } from '../data/migrations.ts';

interface PageRow {
  title: string;
  /** Of its HTML, which is stored like every other file. No record has it. */
  sha256: string;
}

/** The pages of Render, which belong to no workspace. A database from before them has none. */
export const readRenderPages = (db: DatabaseSync): PageRow[] =>
  hasTable(db, 'render_pages')
    ? (db
        .prepare('SELECT title, sha256 FROM render_pages ORDER BY id')
        .all() as unknown as PageRow[])
    : [];
