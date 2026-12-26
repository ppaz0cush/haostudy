// @vitest-environment node
import { expect, it } from 'vitest';
import { explain } from '../../tools/program';

it.each([
  "ENOSPC: no space left on device, copyfile '/tmp/backup.zip' -> '/mnt/backup.zip.part'",
  'database or disk is full',
  'Build failed with 1 error:\n\nFailed to write file\n\nCaused by:\n    No space left on device (os error 28)',
])('says that the disk is full, whoever noticed it: %s', (message) => {
  expect((explain(new Error(message)) as Error).message).toMatch(/^The disk is full\./);
});

it('leaves a fault of the tools as it is, with its stack', () => {
  const fault = new TypeError('Cannot read properties of undefined');
  expect(explain(fault)).toBe(fault);
});
