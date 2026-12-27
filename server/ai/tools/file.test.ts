import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

async function upload(name: string, mimeType: string, content: string | Uint8Array) {
  const body = new Uint8Array(
    typeof content === 'string' ? new TextEncoder().encode(content) : content,
  ).buffer;
  const { id } = await program.ask<{ id: string }>(
    'POST',
    `/files?name=${encodeURIComponent(name)}`,
    body,
    { 'Content-Type': mimeType, 'Content-Length': String(body.byteLength) },
  );
  return id;
}

describe('get_file', () => {
  it('shows an image as an image', async () => {
    const id = await upload('sơ đồ.png', 'image/png', new Uint8Array([137, 80, 78, 71]));
    const [about, image] = await ai.call('get_file', { id: `attachment:${id}` });
    expect(JSON.parse((about as { text: string }).text)).toMatchObject({
      name: 'sơ đồ.png',
      url: `http://localhost/api/v1/files/${id}/content`,
    });
    expect(image).toEqual({ type: 'image', mimeType: 'image/png', data: 'iVBORw==' });
  });

  it('reads a text file in parts, also when the browser did not know what it is', async () => {
    const text = 'SELECT "tên" FROM users; -- 🐘\n'.repeat(3_000);
    const id = await upload('query.sql', 'application/octet-stream', text);
    let together = '';
    let from: number | undefined;
    do {
      const { content, next } = await ai.ask('get_file', { id, from });
      together += content;
      from = next ?? undefined;
    } while (from !== undefined);
    expect(together).toBe(text);
  });

  it('says what everything else is, and who can open it', async () => {
    const pdf = await upload('paper.pdf', 'application/pdf', '%PDF');
    const large = await upload('photo.png', 'image/png', new Uint8Array(800_000));
    for (const id of [pdf, large]) {
      expect(await ai.call('get_file', { id })).toHaveLength(1);
      expect(await ai.ask('get_file', { id })).toMatchObject({
        content: expect.stringContaining('Only the user can open this'),
      });
    }
    await expect(ai.ask('get_file', { id: 'att_unknown' })).rejects.toThrow(/att_unknown/);
  });
});
