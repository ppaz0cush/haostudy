import { readStoredFile } from '../files/files';
import { notNow, PUBLIC_HEADERS } from '../public/notice';
import type { PublicEnv } from '../public/types';
import { findWithPass, takeTicket } from './passes';

/** What the ticket is called in an address. No page would call something of its own like that. */
export const TICKET_IN_ADDRESS = 'haostudy-ticket';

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

function passIn(request: Request): string | undefined {
  const name = cookieName(new URL(request.url));
  for (const part of request.headers.get('Cookie')?.split('; ') ?? []) {
    if (part.startsWith(`${name}=`)) return part.slice(name.length + 1);
  }
  return undefined;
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
  const pass = await takeTicket(DB, link, ticket);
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
  const pass = passIn(request);
  if (!pass || !isOpened(request)) return null;
  const page = await findWithPass(DB, link, pass);
  if (!page) return null;
  const content = await readStoredFile(FILES, page.sha256);
  if (!content) return notNow(`${page.sha256} is not stored`);
  return new Response(content.body, {
    // Never kept by the browser: another page at this address could read it there.
    headers: { ...PUBLIC_HEADERS, 'Cache-Control': 'no-store', 'Content-Security-Policy': ALONE },
  });
}
