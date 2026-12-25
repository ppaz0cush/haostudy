import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createZip, openZip } from './zip';

const IMAGE = Uint8Array.from({ length: 70_000 }, (_, index) => (index * 7919) % 256);
const TEXT = 'Zookeeper, Größe, 分区\n'.repeat(2000);
const ENTRIES = [
  { path: 'data.json', content: new Blob([TEXT]), compress: true },
  { path: 'files/ä.png', content: new Blob([IMAGE]) },
  { path: 'files/empty.txt', content: new Blob([]) },
];

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const change = async (file: Blob, position: number) => {
  const bytes = await bytesOf(file);
  bytes[position]! ^= 0xff;
  return new Blob([bytes]);
};

describe('zip', () => {
  it('gives back exactly what was put in', async () => {
    const { file } = await createZip(ENTRIES);
    expect(file.size).toBeLessThan(IMAGE.length + TEXT.length / 10);
    const files = await openZip(file);
    expect([...files.keys()]).toEqual(ENTRIES.map(({ path }) => path));
    expect(await (await files.get('data.json')!()).text()).toBe(TEXT);
    expect(await bytesOf(await files.get('files/ä.png')!())).toEqual(IMAGE);
    expect((await files.get('files/empty.txt')!()).size).toBe(0);
  });

  it('can be opened by other programs', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'haostudy-zip-')), 'backup.zip');
    writeFileSync(path, await bytesOf((await createZip(ENTRIES)).file));
    // Python is the program most likely to be installed; without it, the format is read by hand.
    const python = `import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; sys.stdout.buffer.write(z.read('data.json'))`;
    try {
      expect(execFileSync('python3', ['-c', python, path], { encoding: 'utf8' })).toBe(TEXT);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const bytes = readFileSync(path);
      const start = 30 + bytes.readUInt16LE(26);
      const packed = bytes.subarray(start, start + bytes.readUInt32LE(18));
      expect(inflateRawSync(packed).toString('utf8')).toBe(TEXT);
    }
  });

  it('notices a file that was damaged or cut off', async () => {
    const { file } = await createZip(ENTRIES);
    const damaged = await openZip(await change(file, file.size - IMAGE.length / 2));
    await expect(damaged.get('files/ä.png')!()).rejects.toThrow('files/ä.png');
    expect(await (await damaged.get('data.json')!()).text()).toBe(TEXT);
    await expect(openZip(file.slice(0, file.size - 100))).rejects.toThrow('incomplete');
    await expect(openZip(new Blob(['nothing like an archive']))).rejects.toThrow('incomplete');
  });
});
