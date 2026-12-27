import { env } from 'cloudflare:workers';
import type { WireRecords } from '@/contract';
import type { Program } from './program';

type Row = Pick<WireRecords['drawings'], 'content' | 'plainText' | 'conflicts' | 'createdAt'>;

/** As a browser does that has shown a drawing: it adds the picture, and changes nothing else. */
export async function storePicture(program: Program, id: string): Promise<void> {
  const row = await env.DB.prepare(
    `SELECT content, plain_text AS plainText, conflicts, created_at AS createdAt, updated_at AS updatedAt
     FROM drawings WHERE id = ?1`,
  )
    .bind(id)
    .first<Row & { updatedAt: string }>();
  const sha256 = 'a'.repeat(64);
  await env.DB.prepare('INSERT OR IGNORE INTO files VALUES (?1, 1, ?2)').bind(sha256, '').run();
  const { createdAt } = row!;
  const file = { name: 'drawing.svg', mimeType: 'image/svg+xml', size: 1, sha256, createdAt };
  const attachmentId = `att_${id}`;
  const preview = { attachmentId, width: 640, height: 320, contentKey: 'k' };
  await program.store([
    { table: 'attachments', id: attachmentId, value: { id: attachmentId, ...file } },
    { table: 'drawings', id, value: { id, ...row!, preview } },
  ]);
}
