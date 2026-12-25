import { MIN_PASSWORD_LENGTH } from '@/data/account';
import { askForSecret } from '../ask.ts';
import { Refusal, type Command } from '../command.ts';
import { changeAccess, setPassword } from '../data/access.ts';
import { userData } from '../data/folder.ts';

export const password: Command = {
  name: 'password',
  summary: 'Sets a new password for the app on this computer when it was forgotten',
  help: `Works only while the app is stopped, and does not need the old password. Asks for the new one, or reads it from the first
line of its input. All browsers have to sign in again. Keys of programs stay valid.

  --data <folder>     Where the data is. Otherwise HAOSTUDY_DATA, or ~/.haostudy`,
  options: { data: { type: 'string' } },
  async run({ option }) {
    const folder = userData(option('data'));
    await changeAccess(folder, async (db) => {
      const chosen = await askForSecret('New password');
      if (chosen.length < MIN_PASSWORD_LENGTH) {
        throw new Refusal(
          `The password needs at least ${MIN_PASSWORD_LENGTH} characters. Nothing was changed.`,
        );
      }
      await setPassword(db, chosen);
    });
    return {
      isFine: true,
      text: 'The new password is valid. All browsers have to sign in again.',
      data: { data: folder.path },
    };
  },
};
