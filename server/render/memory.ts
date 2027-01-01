import { z } from 'zod';
import { nowIso } from '@/domain';
import { mergeTexts } from '@/domain/remembered';
import { PUBLIC_HEADERS } from '../public/notice';
import { findWithToken } from './passes';
import script from 'virtual:page-script';

/** Where a private page sends what it remembers. No page can have this link. */
export const MEMORY_PATH = '/.memory';
/** What one page can remember, in letters. He has many of them, and deletes them when they are done. */
const MOST = 200_000;

const requestSchema = z.object({
  token: z.string().max(100),
  /** The one that the page knows. */
  version: z.int().min(0),
  /** Without them, the page only asks whether there is something new. Null takes one away. */
  changes: z.record(z.string(), z.string().nullable()).optional(),
  /** The page is being closed, and cannot bring anything together any more. Then this happens here. */
  isLast: z.boolean().default(false),
  /** With that, what the page knows of what is there. It is missing when there was no room for it. */
  bases: z.record(z.string(), z.string()).default({}),
});

/** Everybody may hear this. The page has an origin of its own, and without that it would not know whether something was saved. */
const answer = (status: number, content: object = {}): Response =>
  new Response(JSON.stringify(content), {
    status,
    headers: {
      ...PUBLIC_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });

/**
 * What the script in a private page asks for: to save something, or what is there by now. Whoever has the token of the script gets to what this one page remembers, and to nothing else. 404 means
 * that it is not valid any more, 409 that somebody else has saved meanwhile, and 413 that there is no room.
 */
export async function answerMemory(request: Request, db: D1Database): Promise<Response> {
  const body = await readText(request, 4 * MOST);
  if (body === null) return answer(413);
  const asked = requestSchema.safeParse(parse(body));
  if (!asked.success) return answer(404);
  const { token, version, changes, isLast, bases } = asked.data;
  // When somebody saves something at the same moment, what is there by then counts.
  for (let attempt = 0; attempt < 5; attempt++) {
    const page = await findWithToken(db, token);
    if (!page) return answer(404);
    const isBehind = page.version !== version;
    const texts = isBehind || isLast ? (JSON.parse(page.texts) as Texts) : {};
    const present = { version: page.version, ...(isBehind && { texts }) };
    if (!changes) return answer(200, present);
    if (isBehind && !isLast) return answer(409, present);
    const patch = JSON.stringify(isBehind ? mergeChanges(changes, bases, texts) : changes);
    if (patch.length > 2 * MOST) return answer(413);
    const saved = await save(db, page, patch);
    if (saved !== null) return answer(200, { version: saved });
    const latest = await findWithToken(db, token);
    if (latest?.version === page.version) return answer(413);
  }
  throw new Error('Too many pages save at the same moment');
}

type Texts = Record<string, string>;
/** What was changed here, together with what is there by now. */
const mergeChanges = (
  changes: Record<string, string | null>,
  bases: Texts,
  texts: Texts,
): Record<string, string | null> =>
  Object.fromEntries(
    Object.entries(changes).map(([name, mine]) => [
      name,
      // There was no room for its base. But the page knows that it was there, or there would be nothing to take away.
      mine === null && !(name in bases)
        ? null
        : (mergeTexts(bases[name], mine ?? undefined, texts[name]) ?? null),
    ]),
  );

/** Returns the new version. Null when it is not the same any more as it was read, or when there is no room. */
const save = (
  db: D1Database,
  { id, version }: { id: string; version: number },
  patch: string,
): Promise<number | null> =>
  db
    .prepare(
      `INSERT INTO render_memory (page_id, texts, version, updated_at)
       SELECT id, json_patch('{}', ?2), 1, ?3 FROM render_pages WHERE id = ?1 AND length(json_patch('{}', ?2)) <= ?5
       ON CONFLICT (page_id) DO UPDATE SET texts = json_patch(texts, ?2), version = version + 1, updated_at = ?3
         WHERE version = ?4 AND length(json_patch(texts, ?2)) <= ?5
       RETURNING version`,
    )
    .bind(id, patch, nowIso(), version, MOST)
    .first<number>('version');

/** Null when it is longer than that. Everybody can send something here, so nothing is read that nobody needs. */
async function readText(request: Request, most: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    text += decoder.decode(value, { stream: true });
    if (text.length > most) {
      await reader.cancel();
      return null;
    }
  }
}
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const inAttribute = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

interface Remembered {
  /** What the script may know of the pass. */
  token: string;
  version: number;
  texts: string;
  sha256: string;
}

/**
 * The HTML of a page with the script in front that lets it remember. It comes before everything else that runs, but after the line with the "doctype": without that as the first one, a browser shows
 * a page as in 1998. What is stored stays as it is.
 */
export async function withMemory(
  html: ReadableStream<Uint8Array>,
  { token, version, texts, sha256 }: Remembered,
): Promise<ReadableStream<Uint8Array>> {
  const given = JSON.stringify({
    token,
    version,
    texts: JSON.parse(texts) as object,
    html: sha256.slice(0, 8),
  });
  const tag = `<script data-given="${inAttribute(given)}">${script}</script>`;
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const reader = html.getReader();
  // Nobody waits for that: the browser gets the beginning while the rest is still being read.
  void (async () => {
    const start = await readStart(reader);
    const writer = writable.getWriter();
    const at = lengthBeforeScript(start);
    await writer.write(start.subarray(0, at));
    await writer.write(new TextEncoder().encode(tag));
    await writer.write(start.subarray(at));
    writer.releaseLock();
    reader.releaseLock();
    await html.pipeTo(writable);
  })().catch((reason: unknown) => writable.abort(reason).catch(() => {}));
  return readable;
}

/** Enough to have the "doctype" in it, also when comments stand in front. */
const START = 65_536;
async function readStart(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array> {
  let start = new Uint8Array();
  while (start.length < START) {
    const { done, value } = await reader.read();
    if (done) break;
    const longer = new Uint8Array(start.length + value.length);
    longer.set(start);
    longer.set(value, start.length);
    start = longer;
  }
  return start;
}

/** In bytes. The sign for the order of bytes, with which some editors begin a file, has to stay the first thing as well. */
function lengthBeforeScript(start: Uint8Array): number {
  // Each byte is one letter in this.
  const text = new TextDecoder('latin1').decode(start);
  return /^(?:\u00EF\u00BB\u00BF)?(?:(?:\s|<!--(?:(?!-->)[\s\S])*-->|<\?[^>]*>)*<!doctype[^>]*>)?/i.exec(
    text,
  )![0].length;
}
