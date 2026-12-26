import type { IncomingMessage, ServerResponse } from 'node:http';
import { json } from 'node:stream/consumers';
import type { Plugin } from 'vite';
import {
  BACKUP_PATH,
  COMPUTER_PATH,
  GO_BACK_PATH,
  SECOND_FOLDER_PATH,
  UPDATE_PATH,
  type ComputerStatus,
  type SecondFolderRequest,
} from '@/contract';
import { reasonOf } from '@/shared/lib/format';
import { mayCall } from '../../mcp/access.ts';
import type { Updater } from '../versions/update.ts';
import type { DailyBackup } from './daily-backup.ts';

/** Lets the app show and change what the program around it does. The server cannot know any of it. */
export function computerPlugin(daily: DailyBackup, updater: Updater | null): Plugin {
  const status = async (): Promise<ComputerStatus> => ({
    backup: await daily.status(),
    version: (await updater?.status()) ?? null,
  });
  const handlers: Record<string, (request: IncomingMessage) => Promise<void>> = {
    [`GET ${COMPUTER_PATH}`]: async () => undefined,
    [`POST ${BACKUP_PATH}`]: () => daily.look(true),
    [`PUT ${SECOND_FOLDER_PATH}`]: async (request) =>
      daily.chooseSecond(((await json(request)) as SecondFolderRequest).folder),
    [`POST ${UPDATE_PATH}`]: async () => updater?.update(),
    [`POST ${GO_BACK_PATH}`]: async () => updater?.goBack(),
  };
  const answer = async (request: IncomingMessage, response: ServerResponse, path: string) => {
    const handle = handlers[`${request.method} ${path}`];
    if (!mayCall(request)) return send(response, 403, { problem: 'Only the app may do this.' });
    if (!handle) return send(response, 404, { problem: 'This does not exist.' });
    try {
      await handle(request);
      send(response, 200, await status());
    } catch (error) {
      send(response, 400, { problem: reasonOf(error) });
    }
  };
  return {
    name: 'haostudy:computer',
    // The plugin of Cloudflare answers everything that comes to it.
    enforce: 'pre',
    configurePreviewServer({ middlewares }) {
      middlewares.use((request, response, next) => {
        const [path = ''] = (request.url ?? '').split('?');
        if (path !== COMPUTER_PATH && !path.startsWith(`${COMPUTER_PATH}/`)) return next();
        void answer(request, response, path);
      });
    },
  };
}

function send(response: ServerResponse, status: number, content: object): void {
  response
    .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    .end(JSON.stringify(content));
}
