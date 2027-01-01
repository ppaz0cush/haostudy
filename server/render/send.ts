import { readStoredFile } from '../files/files';
import { notNow, PUBLIC_HEADERS } from '../public/notice';
import type { PublicRequest } from '../public/types';
import { findContent } from './pages';

/**
 * What strangers get of a page: its HTML, exactly as it was stored.
 *
 * It can run any script. It must never be sent as HTML from the address of the app, where it could do whatever the user can.
 */
export async function sendPage({
  request,
  env: { DB, FILES },
  target,
  rest,
}: PublicRequest): Promise<Response | null> {
  const sha256 = rest.length === 0 && (await findContent(DB, target.id));
  if (!sha256) return null;
  const etag = `"${sha256}"`;
  // The browser keeps the page, and asks each time whether it is still the same.
  const headers = {
    ...PUBLIC_HEADERS,
    'Cache-Control': 'no-cache',
    ETag: etag,
    // Once he has made it private, a script of another page at this address must not find it in the browser.
    Vary: 'Sec-Fetch-Dest',
  };
  // Cloudflare puts "W/" in front of it when it has compressed the page.
  if (request.headers.get('If-None-Match')?.includes(etag)) {
    return new Response(null, { status: 304, headers });
  }
  if (request.method === 'HEAD') return new Response(null, { headers });
  const content = await readStoredFile(FILES, sha256);
  return content ? new Response(content.body, { headers }) : notNow(`${sha256} is not stored`);
}
