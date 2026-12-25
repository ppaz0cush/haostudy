import { create } from 'zustand';
import {
  createPasswordParameters,
  deriveProof,
  type AccessEntry,
  type AccountStatus,
} from '@/contract';
import { SignedOutError } from './gateway/types';
import { persistence } from './persistence';
import { createConnection } from './server/connection';
import { browserCopy } from './server/copy';
import { checkNow } from './sync';

/** Whoever finds a password with the stored data needs years for one of this length. */
export const MIN_PASSWORD_LENGTH = 12;

interface Access {
  /** Nothing can be loaded or saved until the user signs in, or reloads the page. */
  problem: 'signed-out' | 'outdated' | null;
  /** Whether the user is asked to do that at the moment. */
  isAsking: boolean;
}
export const useAccess = create<Access>()(() => ({ problem: null, isAsking: false }));

let signedInAt = 0;

/** The way from this page to its server. */
export const connection = createConnection({
  onBlocked: (error, sentAt) => {
    const problem = error instanceof SignedOutError ? 'signed-out' : 'outdated';
    // It was on its way while the user signed in, and says nothing about the new session.
    if (problem === 'signed-out' && sentAt < signedInAt) return;
    if (problem === 'signed-out') void forgetCopy();
    // Every attempt to save fails the same way. Once the user has closed the question, it stays closed.
    if (useAccess.getState().problem !== problem) useAccess.setState({ problem, isAsking: true });
  },
});

/** Whoever is not signed in should not find anything in this browser. */
const forgetCopy = () => browserCopy.remove().catch(console.warn);

export const readAccount = (): Promise<AccountStatus> => connection.get('/account');

/** The password itself never leaves this page. */
export async function signIn(password: string): Promise<void> {
  const { password: parameters } = await readAccount();
  if (!parameters) throw new Error('There is no password yet');
  await connection.send('POST', '/account/sign-in', {
    proof: await deriveProof(password, parameters),
  });
  signedInAt = performance.now();
  const { problem } = useAccess.getState();
  useAccess.setState({ problem: null, isAsking: false });
  // Whatever was written while the session had ended, and what others have done since.
  if (problem) void persistence.flush().then(checkNow);
}

const createPassword = async (password: string) => {
  const parameters = createPasswordParameters();
  return { ...parameters, proof: await deriveProof(password, parameters) };
};

/** Chooses the first password of a local server, and signs in. */
export async function setUpPassword(password: string): Promise<void> {
  await connection.send('POST', '/account/set-up', await createPassword(password));
  useAccess.setState({ problem: null });
}

/** Signs out all other browsers. */
export async function changePassword(current: string, next: string): Promise<void> {
  const { password: parameters } = await readAccount();
  if (!parameters) throw new Error('There is no password yet');
  await connection.send('POST', '/account/password', {
    current: await deriveProof(current, parameters),
    next: await createPassword(next),
  });
}

/** Returns false when something is not saved yet, which would only be in this browser then. */
export async function signOut(): Promise<boolean> {
  if (!(await persistence.flush())) return false;
  await connection.send('POST', '/account/sign-out');
  await forgetCopy();
  window.location.reload();
  return true;
}

/** Everybody who can use the data: browsers that are signed in, and keys for programs. */
export const listAccess = async (): Promise<AccessEntry[]> =>
  (await connection.get<{ entries: AccessEntry[] }>('/account/access')).entries;

export async function revokeAccess(id: string): Promise<void> {
  await connection.send('DELETE', `/account/access/${encodeURIComponent(id)}`);
}

/** Returns the key, which is not shown again. */
export const createAccessKey = async (name: string): Promise<string> =>
  (await connection.send<{ key: string }>('POST', '/account/keys', { name })).key;
