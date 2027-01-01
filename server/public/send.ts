import { isPageLink } from '@/domain';
import { sendPrivatePage, takeTicketIn } from '../render/private';
import { kindOf } from './kinds';
import { findPublic } from './links';
import { nothingHere, notNow } from './notice';
import type { PublicEnv } from './types';

/** The link in an address, and what follows. Pages of Render can also lead to each other by the names of their files, such as "kafka-ack.html". */
function readAddress(url: string): { link: string; rest: string[] } | null {
  const [first = '', ...rest] = new URL(url).pathname.slice(1).split('/');
  const link = first.toLowerCase().replace(/\.html?$/, '');
  return isPageLink(link) ? { link, rest } : null;
}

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
    if (!['GET', 'HEAD'].includes(method)) return nothingHere();
    if (PROGRAM.test(new URL(url).pathname)) return await sendProgram(request, env);
    const address = readAddress(url);
    if (!address) return nothingHere();
    const { link, rest } = address;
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
