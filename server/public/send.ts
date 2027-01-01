import { isPageLink } from '@/domain';
import { MEMORY_PATH } from '@/domain/remembered';
import { answerMemory } from '../render/memory';
import { sendPrivatePage, takeTicketIn } from '../render/private';
import { kindOf } from './kinds';
import { findPublic } from './links';
import { nothingHere, notNow, PUBLIC_HEADERS } from './notice';
import type { PublicEnv } from './types';

interface Address {
  link: string;
  rest: string[];
  /** Where it is, when it was written in another way: pages of Render can lead to each other by the names of their files, such as "kafka-ack.html". */
  better: string | null;
}
function readAddress(url: string): Address | null {
  const { pathname, search } = new URL(url);
  const [first = '', ...rest] = pathname.slice(1).split('/');
  const link = first.toLowerCase().replace(/\.html?$/, '');
  if (!isPageLink(link)) return null;
  return { link, rest, better: link === first ? null : `/${[link, ...rest].join('/')}${search}` };
}
/** Whatever is there: nobody has looked yet. What opens a private page is only sent to the address that the page really has. */
const goTo = (address: string): Response =>
  new Response(null, {
    status: 302,
    headers: { ...PUBLIC_HEADERS, Location: address, 'Cache-Control': 'no-store' },
  });

/** The program that shows a page, with its fonts. Everybody can load it from the address of the app as well. */
const PROGRAM = /^\/(assets|excalidraw\/fonts)\/[\w.@/-]+$/;

/**
 * Everything that strangers get. There is no list, and nothing else of HaoStudy. What is private gets exactly the answer of what does not exist.
 *
 * Nothing here knows who has signed in to HaoStudy, and nothing may ever set or read its session: what is at this address can run any script (`server/render`). The user himself opens a
 * private page of Render with a pass for that page alone (`render/passes.ts`).
 */
export async function sendPublic(request: Request, env: PublicEnv): Promise<Response> {
  try {
    const { method, url } = request;
    if (method === 'POST' && new URL(url).pathname === MEMORY_PATH) {
      return await answerMemory(request, env.DB);
    }
    if (!['GET', 'HEAD'].includes(method)) return nothingHere();
    if (PROGRAM.test(new URL(url).pathname)) return await sendProgram(request, env);
    const address = readAddress(url);
    if (!address) return nothingHere();
    const { link, rest, better } = address;
    if (better) return goTo(better);
    const isPage = rest.length === 0;
    const onward = isPage && (await takeTicketIn(request, env, link));
    if (onward) return onward;
    const target = await findPublic(env.DB, link);
    const answer = target
      ? await kindOf(target.kind)?.({ request, env, target, rest })
      : isPage && (await sendPrivatePage(request, env, link));
    if (!answer) return nothingHere();
    if (method === 'GET') return answer;
    await answer.body?.cancel();
    return new Response(null, answer);
  } catch (error) {
    return notNow(error);
  }
}

async function sendProgram(request: Request, { ASSETS }: PublicEnv): Promise<Response> {
  const file = await ASSETS.fetch(request);
  // Without a file, the app would be sent in its place.
  const isPage = file.headers.get('Content-Type')?.startsWith('text/html');
  return (file.ok || file.status === 304) && !isPage ? file : nothingHere();
}
