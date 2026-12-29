import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { Refusal } from './command.ts';
import { userFolder } from './data/home.ts';

/** `npm start` serves the user's own data there. Development and tests never use it. */
export const APP_PORT = 5180;
export const DEV_PORT = 5181;

/** The port from the option `--port` or the variable PORT, or else the usual one. */
export function choosePort(option: string | undefined, usual: number): number {
  const chosen = option ?? (process.env.PORT || usual);
  const port = Number(chosen);
  if (Number.isInteger(port) && port >= 1024 && port <= 65535) return port;
  throw new Refusal(
    `“${chosen}” cannot be used as a port. Choose a number from 1024 to 65535 with --port, or in the variable PORT.`,
  );
}

/** For `start` when nobody has chosen one: only the user's data is served at the address that he opens. */
export const usualPort = async (folder: string): Promise<number> =>
  folder === userFolder() ? APP_PORT : findFreePort();

/**
 * For development. Several agents have a server each and know nothing of the others, so without a choice Vite goes on from the
 * usual port to the next one that is free.
 */
export async function chooseDevPort(
  option: string | undefined,
): Promise<{ port: number; strictPort: boolean }> {
  const port = choosePort(option, DEV_PORT);
  const isChosen = Boolean(option ?? process.env.PORT);
  if (port === APP_PORT || (isChosen && !(await isFree(port)))) {
    const owner = port === APP_PORT ? 'The app of the user' : 'Something else';
    throw new Refusal(`${owner} uses port ${port}. Without --port and PORT, a free one is taken.`);
  }
  return { port, strictPort: isChosen };
}

/** Any that nobody uses at the moment. */
export async function findFreePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** Whether nobody listens there. Vite would only notice it after everything else was done. */
export async function isFree(port: number): Promise<boolean> {
  const server = createServer().listen(port);
  try {
    await once(server, 'listening');
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') return false;
    throw error;
  } finally {
    server.close();
  }
}
