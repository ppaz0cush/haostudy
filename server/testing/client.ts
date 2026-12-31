import { env, exports } from 'cloudflare:workers';
import {
  API_PATH,
  createPasswordParameters,
  SESSION_HEADER,
  toBase64Url,
  type AccountStatus,
  type ErrorBody,
} from '@/contract';

/** A proof as a browser would derive it. Deriving a real one takes a moment and changes nothing here. */
export const proofOf = (password: string): string =>
  toBase64Url(new TextEncoder().encode(password.padEnd(32, '.')));

/** The first password of a test, in the form in which a browser sends it. */
export const newPassword = (password: string) => ({
  ...createPasswordParameters(),
  proof: proofOf(password),
});

interface Options {
  /** Where the page is that sends the requests. */
  origin?: string;
  key?: string;
  address?: string;
  /** What comes before the path of the API: nothing, or that of another workspace. */
  base?: string;
}

/** Something that talks to the server like the app in a browser, and remembers what both of them would. */
export function createClient({
  origin = 'http://localhost',
  key,
  address,
  base = '',
}: Options = {}) {
  let cookies = new Map<string, string>();
  let half: string | null = null;
  const remember = async (response: Response) => {
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = '', value] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    if (response.headers.getSetCookie().length === 0) return;
    ({ half = null } = await response.clone().json<{ half?: string | null }>());
  };
  const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await exports.default.fetch(
      new Request(`${new URL(origin).origin}${base}${API_PATH}${path}`, {
        method,
        headers: {
          Origin: origin,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Edg/140.0',
          ...(cookies.size > 0 ? { Cookie: cookieHeader() } : {}),
          ...(half ? { [SESSION_HEADER]: half } : {}),
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
          ...(address ? { 'CF-Connecting-IP': address } : {}),
          ...(body !== undefined && !(body instanceof ArrayBuffer)
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...headers,
        },
        body: body === undefined || body instanceof ArrayBuffer ? body : JSON.stringify(body),
      }),
    );
    await remember(response);
    return response;
  };
  /** The answer as an object, with the code when it is an error. */
  const ask = async <T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<T & Partial<ErrorBody>> => (await send(method, path, body, headers)).json();
  return {
    send,
    ask,
    signIn: (password: string) => ask('POST', '/account/sign-in', { proof: proofOf(password) }),
    status: () => ask<AccountStatus>('GET', '/account'),
    /** What it would show or give away: its cookies by name, and the half of the session that the page keeps. */
    memory: () => ({ cookies: new Map(cookies), half }),
    /** Goes on with what somebody else has remembered. */
    takeOver(memory: { cookies: Map<string, string>; half?: string | null }) {
      cookies = new Map(memory.cookies);
      half = memory.half ?? null;
    },
  };
}
export type Client = ReturnType<typeof createClient>;

/** A key for a program, from somebody whose password is "first". */
export async function createKey(client: Client, name: string): Promise<string> {
  const request = { name, proof: proofOf('first') };
  return (await client.ask<{ key: string }>('POST', '/account/keys', request)).key;
}

/** Somebody who has just chosen the first password. */
export async function signedInClient(options?: Options): Promise<Client> {
  const client = createClient(options);
  await env.DB.prepare('DELETE FROM credentials').run();
  await client.ask('POST', '/account/set-up', newPassword('first'));
  return client;
}
