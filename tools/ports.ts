import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { Refusal } from './command.ts';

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
