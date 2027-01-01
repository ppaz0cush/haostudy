import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { expect, type Download, type Page } from '@playwright/test';

/** Everything is stored, read back and loaded again, which takes a while on a busy machine. */
export const REPLACING = { timeout: 30_000 };

export async function download(page: Page, button: string): Promise<Download> {
  const started = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  return started;
}

/** The records in a downloaded backup, which are the first file of the archive. */
export async function contentOf(backup: Download) {
  expect(backup.suggestedFilename()).toMatch(/^haostudy-.*\.zip$/);
  const archive = await readFile(await backup.path());
  const start = 30 + archive.readUInt16LE(26);
  const packed = archive.subarray(start, start + archive.readUInt32LE(18));
  return JSON.parse(inflateRawSync(packed).toString('utf8'));
}

/** A backup of what is there now with something that does not fit together, for a field that takes files. */
export async function backupWithMistake(page: Page) {
  await page.goto('/settings/data');
  const content = await contentOf(await download(page, 'Download'));
  content.collections.concepts[0].topicIds.push('top_gone');
  const buffer = Buffer.from(JSON.stringify(content));
  return { name: 'notes.json', mimeType: 'application/json', buffer };
}
export const CORRECTION =
  '1 record with a reference to something that does not exist was corrected';
