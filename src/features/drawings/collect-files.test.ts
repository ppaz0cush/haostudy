import { expect, it } from 'vitest';
import { collectFiles } from './collect-files';

it('keeps images that could not be loaded, and stores new ones', async () => {
  const blobs: Record<string, Blob> = { added: new Blob(['png'], { type: 'image/png' }) };
  const draft = {
    fileIds: ['unreadable', 'added', 'unknown'],
    readFile: (id: string) => blobs[id] ?? null,
  };
  const { files, newFiles } = collectFiles(draft, { unreadable: 'att_1', deleted: 'att_2' });
  expect(newFiles).toHaveLength(1);
  expect(files).toEqual({ unreadable: 'att_1', added: newFiles[0]!.id });
  expect(await newFiles[0]!.blob.text()).toBe('png');
});
