import { newKeySchema } from '@/contract';
import { createSession } from '../../server/auth/sessions.ts';
import { Refusal, type Command } from '../command.ts';
import { changeAccess } from '../data/access.ts';
import { userData } from '../data/folder.ts';

export const createKey: Command = {
  name: 'create-key',
  usage: '<name>',
  summary: 'Creates a key with which a program or an AI agent can use the app on this computer',
  help: `Works only while the app is stopped. While it is running, Settings does the same, and that is also the way for the published
app. The key is shown only once. It allows everything except managing access and deleting for
good. Settings can take it back.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy`,
  options: { data: { type: 'string' } },
  async run({ words, option }) {
    const { success, data: name } = newKeySchema.shape.name.safeParse(words.join(' '));
    if (!success) {
      throw new Refusal('Say who will use the key, in up to 60 characters: create-key <name>');
    }
    const { token } = await changeAccess(userData(option('data')), (db) =>
      createSession(db, 'key', name),
    );
    return {
      isFine: true,
      text: `${token}\n\nThis is the key for “${name}”. It cannot be shown again. Programs send it as “Authorization: Bearer <key>”.`,
      data: { key: token, name },
    };
  },
};
