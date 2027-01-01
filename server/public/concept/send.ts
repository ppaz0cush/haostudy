import { PUBLIC_CONTENT, type PublicConcept, type PublicDrawing } from '@/contract';
import {
  EMPTY_DRAWING,
  nodesIn,
  onOneLine,
  type DocBlock,
  type DrawingContent,
  type Id,
} from '@/domain';
import { readAttachment, sendContent } from '../../files/files';
import { read } from '../../shared/read';
import { all, allOf, belongsTo, isOneOf, select, withIds } from '../../shared/selection';
import { databaseOf } from '../../workspaces/spaces';
import { publicAddress } from '../address';
import { findAllPublic } from '../links';
import { PUBLIC_HEADERS } from '../notice';
import type { PublicEnv, PublicRequest } from '../types';
import { publicDrawing, type ShownKnowledge } from './drawing';
import { conceptMeant, createLinkFor, createNet, linksNamedIn, type PublicPlaces } from './links';
import { publicText } from './text';

/**
 * The page of a concept for everybody: `/<concept>` is the page with its text, `/<concept>/<drawing>` a drawing on it, and `/<concept>/<file>` and `/<concept>/<drawing>/<file>` a picture or
 * another file. Each request looks at the page as it is saved at this moment: what is not on it does not exist here, whoever knows its id. Drawings come one by one, because taking a
 * large one apart needs most of the 10 ms that a request may compute.
 */
export async function sendConcept({
  request,
  env,
  target: { id, space },
  rest: [first, second, ...more],
}: PublicRequest): Promise<Response | null> {
  if (!space || more.length > 0) return null;
  const db = databaseOf(space, env.DB);
  const page = await findPage(db, id);
  if (!page) return null;
  const { title, workspaceId, blocks: stored } = page;
  const blocks = JSON.parse(stored ?? '[]') as DocBlock[];
  if (first === undefined) {
    const places = await findPlaces(db, env, request, `${title} ${stored}`);
    return sendHtml(env, request, await readText(db, { id, title, blocks }, places));
  }

  const { drawingIds, fileIds } = publicText(blocks, NOBODY(id));
  if (second === undefined && fileIds.has(first)) {
    return sendFile(env, workspaceId, first, request);
  }
  if (!drawingIds.has(first)) return null;
  const content = await db
    .prepare(
      `SELECT d.content FROM workspaces w CROSS JOIN drawings d ON d.workspace_id = w.id AND d.id = ?1
       WHERE w.status = 'current'`,
    )
    .bind(first)
    .first<string>('content');
  if (content === null) return null;
  const drawing = JSON.parse(content) as DrawingContent;
  if (second === undefined) {
    return sendDrawing(db, drawing, id, await findPlaces(db, env, request, content));
  }
  // Only what is still in it: a picture that was deleted there stays in its list for undo.
  const files = Object.values(publicDrawing(drawing, NOTHING_KNOWN)?.content.files ?? {});
  return files.includes(second) ? sendFile(env, workspaceId, second, request) : null;
}

const findPage = (db: D1Database, id: Id) =>
  db
    .prepare(
      `SELECT c.title, c.workspace_id AS workspaceId, d.blocks FROM workspaces w CROSS JOIN concepts c ON c.workspace_id = w.id AND c.id = ?1
       LEFT JOIN documents d ON d.workspace_id = c.workspace_id AND d.id = c.document_id WHERE w.status = 'current'`,
    )
    .bind(id)
    .first<{ title: string; workspaceId: string; blocks: string | null }>();

/** Whether a drawing on the page of this concept has a picture that is cropped. Null when there is no such concept. */
export async function showsCropped(db: D1Database, id: Id): Promise<boolean | null> {
  const page = await findPage(db, id);
  if (!page) return null;
  const { drawingIds } = publicText(JSON.parse(page.blocks ?? '[]') as DocBlock[], NOBODY(id));
  if (drawingIds.size === 0) return false;
  const found = await db
    .prepare(
      `SELECT 1 FROM json_each(?2) j CROSS JOIN drawings d ON d.workspace_id = ?1 AND d.id = j.value
       WHERE instr(d.content, '"crop":{') > 0 LIMIT 1`,
    )
    .bind(page.workspaceId, JSON.stringify([...drawingIds]))
    .first();
  return found !== null;
}

/** Enough for finding out what a page or a drawing shows. */
const NOBODY = (conceptId: Id) => ({ conceptId, linkFor: () => null, titleOf: () => undefined });
const NOTHING_KNOWN: ShownKnowledge = {
  titleOf: () => undefined,
  relationships: [],
  kinds: [],
  linkFor: () => null,
  clean: (text) => text,
};

/** What is public of everything that a stored text or drawing names. */
async function findPlaces(
  db: D1Database,
  env: PublicEnv,
  { url }: Request,
  stored: string,
): Promise<PublicPlaces> {
  const address = publicAddress(env, url);
  const found = await findAllPublic(db, linksNamedIn(stored, address));
  return { address, isPublic: (link) => found.has(link) };
}

const questionsIn = (blocks: readonly DocBlock[]): Id[] =>
  blocks.flatMap(({ type, props, children }) => {
    const id = type === 'question' ? conceptMeant(String(props.href)) : null;
    return [...(id ? [id] : []), ...questionsIn(children)];
  });

/** The name for the window, and everything as JSON. */
async function readText(
  db: D1Database,
  { id, title, blocks: stored }: { id: Id; title: string; blocks: readonly DocBlock[] },
  places: PublicPlaces,
): Promise<{ name: string; json: string }> {
  const questionIds = questionsIn(stored);
  const { questions } =
    questionIds.length > 0
      ? await read(db, { questions: withIds('concepts', questionIds) })
      : { questions: [] };
  const titles = new Map(questions.map(({ value }) => [value.id, value.title]));
  const { blocks, drawingIds, fileIds } = publicText(stored, {
    conceptId: id,
    linkFor: createLinkFor(places),
    titleOf: (questionId) => titles.get(questionId),
  });
  const net = createNet(places, new Set([id, ...drawingIds, ...fileIds]));
  return {
    name: onOneLine(net.clean(title)),
    json: net.toJson({ id, title, blocks } satisfies PublicConcept),
  };
}

async function sendDrawing(
  db: D1Database,
  drawing: DrawingContent,
  conceptId: Id,
  places: PublicPlaces,
): Promise<Response | null> {
  const net = createNet(places, new Set([conceptId, ...Object.values(drawing.files ?? {})]));
  const shown: PublicDrawing | null = publicDrawing(drawing, {
    ...NOTHING_KNOWN,
    // Nothing in Excalidraw changes with what its concepts are called or how they are connected.
    ...(drawing.format !== EMPTY_DRAWING.format && (await readKnowledge(db, drawing))),
    linkFor: createLinkFor(places),
    clean: net.clean,
  });
  if (!shown) return null;
  return new Response(net.toJson(shown), {
    headers: { ...PUBLIC_HEADERS, ...FRESH, 'Content-Type': 'application/json' },
  });
}

async function readKnowledge(
  db: D1Database,
  drawing: DrawingContent,
): Promise<Omit<ShownKnowledge, 'linkFor' | 'clean'>> {
  const ids = [...new Set(nodesIn(drawing).flatMap(({ conceptId }) => conceptId ?? []))];
  const { concepts, lines, kinds } = await read(db, {
    concepts: withIds('concepts', ids),
    lines: select(
      'relationships',
      allOf([belongsTo(ids, 'relationships_by_source'), isOneOf('t.target_id', ids)]),
    ),
    kinds: all('relationshipTypes'),
  });
  const titles = new Map(concepts.map(({ value }) => [value.id, value.title]));
  return {
    titleOf: (conceptId) => titles.get(conceptId),
    relationships: lines.map(({ value }) => value),
    kinds: kinds.map(({ value }) => value),
  };
}

/** Nothing of it may be shown once he has stopped sharing it, also not when somebody goes back to it. */
const FRESH = { 'Cache-Control': 'no-store' };

/** Without the name that the file had on his computer. Where the page shows one, it is in the text. */
async function sendFile(
  { DB, FILES }: PublicEnv,
  workspaceId: string,
  id: Id,
  request: Request,
): Promise<Response | null> {
  const file = await readAttachment(DB, workspaceId, id);
  return (
    file &&
    sendContent(FILES, file, request, (isShown) => ({
      ...PUBLIC_HEADERS,
      // The browser asks each time whether it may still show it.
      'Cache-Control': 'no-cache',
      'Content-Disposition': isShown ? 'inline' : 'attachment',
    }))
  );
}

/** What the page may do. Pictures and videos can come from everywhere, as in the app, and nothing else. */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https: http:",
  "media-src 'self' https: http:",
  "font-src 'self' data:",
  "connect-src 'self' data:",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

async function sendHtml(
  { ASSETS }: PublicEnv,
  { url }: Request,
  { name, json }: { name: string; json: string },
): Promise<Response> {
  const page = await ASSETS.fetch(new URL('/reader', url));
  if (!page.ok) throw new Error(`The page for reading is missing: ${page.status}`);
  const html = await page.text();
  // While the app is developed, Vite adds scripts of its own to every page.
  const isBuilt = !html.includes('/@vite/client');
  return new Response(
    html
      // They are for whoever builds the page.
      .replaceAll(/<!--.*?-->/gs, '')
      .replace(/<title>.*?<\/title>/s, () => `<title>${escapeHtml(name)}</title>`)
      .replace(
        '</head>',
        () =>
          // Within a script, only "<" could end it.
          `<script type="application/json" id="${PUBLIC_CONTENT}">${json.replaceAll('<', String.raw`\u003c`)}</script></head>`,
      ),
    {
      headers: {
        ...PUBLIC_HEADERS,
        ...FRESH,
        ...(isBuilt && { 'Content-Security-Policy': POLICY }),
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
      },
    },
  );
}
