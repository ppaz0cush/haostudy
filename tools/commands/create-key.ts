import { existsSync } from 'node:fs';
import { newKeySchema } from '@/contract';
import { createSession } from '../../server/auth/sessions.ts';
import { Refusal, type Command } from '../command.ts';
import { databaseIn, dataFolderAt } from '../data/folder.ts';
import { whileStopped } from '../data/lock.ts';
import { openRuntime } from '../data/runtime.ts';

export const createKey: Command = {
  name: 'create-key',
  usage: '<name>',
  summary: 'Creates a key with which a program or an AI can use an app on this computer',
  help: `For trying the app out as a program. Works only while it is stopped. While it is running, Settings does the same, and that
is also the way for the website. The key is shown only once.

  --data <folder>     Where the data is, for example .wrangler for that of development`,
  options: { data: { type: 'string' } },
  async run({ words, option }) {
    const { success, data: name } = newKeySchema.shape.name.safeParse(words.join(' '));
    const data = option('data');
    if (!success || data === undefined) {
      throw new Refusal(
        'Say who will use the key, in up to 60 characters, and where: create-key <name> --data <folder>',
      );
    }
    const folder = dataFolderAt(data);
    // The runtime would create a database where there is none.
    if (!existsSync(databaseIn(folder.state))) {
      throw new Refusal(`There is no data in ${folder.path} yet.`);
    }
    const token = await whileStopped(folder, async () => {
      const { db, close } = await openRuntime(folder.state);
      try {
        return (await createSession(db, 'key', name)).token;
      } finally {
        await close();
      }
    });
    return {
      isFine: true,
      text: `${token}\n\nThis is the key for “${name}”. It cannot be shown again. Programs send it as “Authorization: Bearer <key>”.`,
      data: { key: token, name },
    };
  },
};
