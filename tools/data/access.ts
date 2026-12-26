import { existsSync } from 'node:fs';
import { createPasswordParameters, deriveProof } from '@/contract';
import { readCredentials, replacePassword, setFirstPassword } from '../../server/auth/password.ts';
import { deleteOtherBrowsers } from '../../server/auth/sessions.ts';
import { Refusal } from '../command.ts';
import { databaseIn, type DataFolder } from './folder.ts';
import { whileStopped } from './while-stopped.ts';
import { openRuntime, type Runtime } from './runtime.ts';

/** Changes who may use the app on this computer. */
export function changeAccess<T>(
  folder: DataFolder,
  change: (db: Runtime['db']) => Promise<T>,
): Promise<T> {
  // The runtime would create an installation where there is none.
  if (!existsSync(databaseIn(folder.state))) {
    throw new Refusal(
      `There is no data in ${folder.path} yet. HaoStudy asks for a password when it is opened for the first time.`,
    );
  }
  return whileStopped(folder, async () => {
    const runtime = await openRuntime(folder.state);
    try {
      return await change(runtime.db);
    } finally {
      await runtime.close();
    }
  });
}

/** As when somebody changes it in the app: all browsers have to sign in again, keys stay valid. */
export async function setPassword(db: Runtime['db'], password: string): Promise<void> {
  const parameters = createPasswordParameters();
  const next = { ...parameters, proof: await deriveProof(password, parameters) };
  if (!(await readCredentials(db))) return setFirstPassword(db, next);
  await db.batch([
    await replacePassword(db, next),
    deleteOtherBrowsers(db, ''),
    // Whoever has forgotten it has probably tried so often that the right one would be refused for a while.
    db.prepare('DELETE FROM failed_sign_ins'),
  ]);
}
