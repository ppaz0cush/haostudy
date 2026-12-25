import { env, exports } from 'cloudflare:workers';
import {
  API_PATH,
  createPasswordParameters,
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
}

/** Something that talks to the server and remembers its cookies, like a browser. */
export function createClient({ origin = 'http://localhost', key, address }: Options = {}) {
  let cookie = '';
  const send = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const response = await exports.default.fetch(
      new Request(`${new URL(origin).origin}${API_PATH}${path}`, {
        method,
        headers: {
          Origin: origin,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Edg/140.0',
          ...(cookie ? { Cookie: cookie } : {}),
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
    const received = response.headers.get('Set-Cookie');
    if (received) cookie = received.split(';')[0] ?? '';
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
    get cookie() {
      return cookie;
    },
    set cookie(value: string) {
      cookie = value;
    },
  };
}
export type Client = ReturnType<typeof createClient>;

/** Somebody who has just chosen the first password. */
export async function signedInClient(options?: Options): Promise<Client> {
  const client = createClient(options);
  await env.DB.prepare('DELETE FROM credentials').run();
  await client.ask('POST', '/account/set-up', newPassword('first'));
  return client;
}
