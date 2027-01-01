import { readStoredFile } from '../files/files';
import { notNow, PUBLIC_HEADERS } from '../public/notice';
import type { PublicEnv } from '../public/types';
import { withMemory } from './memory';
import { findWithPass, scriptTokenOf, takeTicket, TICKET_IN_ADDRESS } from './passes';

/**
 * Every page can run any script, and all of them are at one address. So a page that is private gets an origin of its own, which nobody else has: what is public, and every other private
 * page, is a stranger for it. In return it has no storage in the browser: `page-script` brings one.
 *
 * What it opens in another tab is free of all this, or websites that he opens from there would not work.
 */
const ALONE =
  'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock allow-presentation';

/**
 * Whether the browser opens it in a tab. A script of another page that asks for it, or that puts it into a frame, says something else here, and no script can change that. It would get the
 * pass of the user along, because a browser sends cookies to an address whoever asks.
 */
const isOpened = ({ method, headers }: Request): boolean =>
  method === 'GET' &&
  headers.get('Sec-Fetch-Mode') === 'navigate' &&
  headers.get('Sec-Fetch-Dest') === 'document';

function cookieName({ protocol, port }: URL): string {
  if (protocol === 'https:') return '__Secure-page';
  // Two servers on the same computer would overwrite the cookie of each other.
  return port ? `page_${port}` : 'page';
}

/** All of them: a page at this address can set others with this name, and would lock him out otherwise. Not more than a few, because each one is looked up. */
function passesIn(request: Request): string[] {
  const name = `${cookieName(new URL(request.url))}=`;
  return (request.headers.get('Cookie')?.split('; ') ?? [])
    .flatMap((part) => (part.startsWith(name) ? [part.slice(name.length)] : []))
    .slice(0, 5);
}

/** Null when it is no ticket. Otherwise the browser goes on to the address without it, whether it was valid or not: there, it finds the page or nothing. */
export async function takeTicketIn(
  request: Request,
  { DB }: PublicEnv,
  link: string,
): Promise<Response | null> {
  const url = new URL(request.url);
  const ticket = url.searchParams.get(TICKET_IN_ADDRESS);
  if (ticket === null || !isOpened(request)) return null;
  // When the database does not answer, the next request says so. Here, the ticket would stay in the address.
  const pass = await takeTicket(DB, link, ticket).catch(() => null);
  url.searchParams.delete(TICKET_IN_ADDRESS);
  const headers = new Headers({
    ...PUBLIC_HEADERS,
    Location: `/${link}${url.search}`,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  if (pass) {
    const isSecure = url.protocol === 'https:' ? '; Secure' : '';
    // The row decides when it ends. "Lax", because he comes from HaoStudy, which is another address.
    headers.set(
      'Set-Cookie',
      `${cookieName(url)}=${pass}; Path=/${link}; Max-Age=31536000; HttpOnly; SameSite=Lax${isSecure}`,
    );
  }
  return new Response(null, { status: 303, headers });
}

/** A page that is private, for a browser that has the pass for it. Null for everybody else, as if there were none. */
export async function sendPrivatePage(
  request: Request,
  { DB, FILES }: PublicEnv,
  link: string,
): Promise<Response | null> {
  const passes = isOpened(request) ? passesIn(request) : [];
  const page = passes.length > 0 && (await findWithPass(DB, link, passes));
  if (!page) return null;
  const content = await readStoredFile(FILES, page.sha256);
  if (!content) return notNow(`${page.sha256} is not stored`);
  const token = await scriptTokenOf(page.pass);
  return new Response(await withMemory(content.body, { ...page, token }), {
    // Never kept by the browser: another page at this address could read it there.
    headers: { ...PUBLIC_HEADERS, 'Cache-Control': 'no-store', 'Content-Security-Policy': ALONE },
  });
}
