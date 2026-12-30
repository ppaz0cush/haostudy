import { isPageLink } from '@/domain';
import type { Env } from '../env';
import { readStoredFile } from '../files/files';
import { nothingHere, notNow, PUBLIC_HEADERS } from './notice';
import { findContent } from './pages';

/** What the pages are called on a computer that has no Worker of its own for them. Browsers know that every name below "localhost" is this computer. */
const NAME_HERE = 'render.localhost';

/** Whether everybody asks here, and not the app. On the website never: there, what everybody asks for comes through the door. */
export const isPublicAddress = (url: string, { ENVIRONMENT }: Pick<Env, 'ENVIRONMENT'>): boolean =>
  ENVIRONMENT !== 'production' && new URL(url).hostname === NAME_HERE;

/** Where everybody finds the pages, for an app that was opened at this address. */
export function publicAddress(
  { RENDER_ADDRESS }: Pick<Env, 'RENDER_ADDRESS'>,
  url: string,
): string {
  if (RENDER_ADDRESS) return RENDER_ADDRESS;
  const address = new URL(url);
  address.hostname = NAME_HERE;
  return address.origin;
}

/** The link in an address. Pages can also lead to each other by the names of their files, such as "kafka-ack.html". */
function linkIn(url: string): string | null {
  const link = new URL(url).pathname
    .slice(1)
    .toLowerCase()
    .replace(/\.html?$/, '');
  return isPageLink(link) ? link : null;
}

/**
 * Everything that strangers get: the HTML of a page, exactly as it was stored. There is no list, and nothing else of HaoStudy.
 *
 * A page can run any script. It must never be sent as HTML from the address of the app, where it could do whatever the user can.
 */
export async function sendPublicPage(
  request: Request,
  { DB, FILES }: Pick<Env, 'DB' | 'FILES'>,
): Promise<Response> {
  try {
    const isReading = ['GET', 'HEAD'].includes(request.method);
    const link = isReading ? linkIn(request.url) : null;
    const sha256 = link && (await findContent(DB, link));
    if (!sha256) return nothingHere();
    const etag = `"${sha256}"`;
    // The browser keeps the page, and asks each time whether it is still the same.
    const headers = { ...PUBLIC_HEADERS, 'Cache-Control': 'no-cache', ETag: etag };
    // Cloudflare puts "W/" in front of it when it has compressed the page.
    if (request.headers.get('If-None-Match')?.includes(etag)) {
      return new Response(null, { status: 304, headers });
    }
    if (request.method === 'HEAD') return new Response(null, { headers });
    const content = await readStoredFile(FILES, sha256);
    return content ? new Response(content.body, { headers }) : notNow(`${sha256} is not stored`);
  } catch (error) {
    return notNow(error);
  }
}
