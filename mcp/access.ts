import type { IncomingMessage } from 'node:http';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether a request comes from this computer and is meant for this server. The name is checked as
 * well, because a website can point its own name at this computer.
 */
function isLocal({ socket, headers }: IncomingMessage): boolean {
  if (!LOOPBACK.has(socket.remoteAddress ?? '')) return false;
  const [, name, port] = /^(.*?)(?::(\d+))?$/.exec(headers.host ?? '') ?? [];
  return LOCAL_NAMES.has(name ?? '') && Number(port ?? 80) === socket.localPort;
}

const ownOrigin = ({ headers }: IncomingMessage) => `http://${headers.host}`;

/** Programs send no origin. Browsers do, and no other website may talk to the app. */
export const mayCall = (request: IncomingMessage): boolean =>
  isLocal(request) &&
  (request.headers.origin === undefined || request.headers.origin === ownOrigin(request));

/** A tab always has an origin, and it must be the app itself. */
export const mayConnectTab = (request: IncomingMessage): boolean =>
  isLocal(request) && request.headers.origin === ownOrigin(request);

export const tokenOf = (authorization: string | null): string =>
  /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1] ?? '';
