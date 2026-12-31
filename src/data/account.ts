import { create } from 'zustand';
import {
  createPasswordParameters,
  deriveProof,
  type AccessEntry,
  type AccountStatus,
  type Permission,
  type SignedIn,
} from '@/contract';
import { API_BASE } from '@/shared/config/space';
import { SignedOutError } from './gateway/types';
import { persistence } from './persistence';
import { createConnection, RequestError } from './server/connection';
import { browserCopy } from './server/copy';
import { checkNow } from './sync';

/** The owner's choice. Slow guessing (contract/password.ts) protects one this short only if it is not a common word. */
export const MIN_PASSWORD_LENGTH = 9;

interface Access {
  /** Nothing can be loaded or saved until the user signs in, or reloads the page. */
  problem: 'signed-out' | 'outdated' | null;
  /** Whether the user is asked to do that at the moment. */
  isAsking: boolean;
}
export const useAccess = create<Access>()(() => ({ problem: null, isAsking: false }));

let signedInAt = 0;

/** All tabs share it. Other servers on the same computer cannot read it, unlike the cookie (server/auth/access.ts). */
const HALF = 'haostudy:session';
/** The storage of the browser can be full of text that waits for signing in. Then only this tab knows it. */
let ownHalf: string | null = null;

function keepHalf(half: string | null): void {
  ownHalf = half;
  localStorage.removeItem(HALF);
  try {
    if (half) localStorage.setItem(HALF, half);
  } catch (error) {
    console.warn(error);
  }
}

const isWriting = () => document.activeElement?.matches(':read-write') ?? false;

/** The way from this page to its server, and to the data of its workspace. */
export const connection = createConnection({
  origin: API_BASE,
  readHalf: () => localStorage.getItem(HALF) ?? ownHalf,
  onBlocked: (error, sentAt) => {
    const problem = error instanceof SignedOutError ? 'signed-out' : 'outdated';
    // It was on its way while the user signed in, and says nothing about the new session.
    if (problem === 'signed-out' && sentAt < signedInAt) return;
    if (problem === 'signed-out') void forgetCopy();
    // Every attempt to save fails the same way. Once the user has closed the question, it stays closed.
    if (useAccess.getState().problem === problem) return;
    // An update must not take the keyboard away in the middle of a word. The bar about unsaved changes says the same.
    useAccess.setState({ problem, isAsking: problem === 'signed-out' || !isWriting() });
  },
});

/** Whoever is not signed in should not find anything in this browser. */
function forgetCopy(): Promise<void> {
  // Notes of boxes that were copied (features/reading/copied-notes.ts). All else that is kept there is only how things look.
  localStorage.removeItem('haostudy:copied-notes');
  return browserCopy.remove().catch(console.warn);
}

export const readAccount = (): Promise<AccountStatus> => connection.get('/account');

/** Shows that somebody knows the password, which itself never leaves this page. */
async function proveWith(password: string): Promise<string> {
  const { password: parameters } = await readAccount();
  if (!parameters) throw new Error('There is no password yet');
  return deriveProof(password, parameters);
}

export async function signIn(password: string): Promise<void> {
  const proof = await proveWith(password);
  const { half } = await connection.send<SignedIn>('POST', '/account/sign-in', { proof });
  keepHalf(half);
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

/** Lets an AI in. Returns where the browser has to go, so that the AI gets to know it. */
export async function connectAi(
  request: string,
  permission: Permission,
  password: string,
): Promise<string> {
  const proof = await proveWith(password);
  const body = { request, permission, proof };
  return (await connection.send<{ wayBack: string }>('POST', '/account/connect', body)).wayBack;
}

/** Chooses the first password of a local server, and signs in. */
export async function setUpPassword(password: string): Promise<void> {
  const request = await createPassword(password);
  keepHalf((await connection.send<SignedIn>('POST', '/account/set-up', request)).half);
  useAccess.setState({ problem: null });
}

/** Signs out all other browsers. */
export async function changePassword(current: string, next: string): Promise<void> {
  await connection.send('POST', '/account/password', {
    current: await proveWith(current),
    next: await createPassword(next),
  });
}

/** Returns false when something is not saved yet, which would only be in this browser then. */
export async function signOut(): Promise<boolean> {
  if (!(await persistence.flush())) return false;
  await connection.send('POST', '/account/sign-out');
  keepHalf(null);
  await forgetCopy();
  window.location.reload();
  return true;
}

/** Everybody who can use the data: browsers that are signed in, AIs, and keys for programs. */
export const listAccess = async (): Promise<AccessEntry[]> =>
  (await connection.get<{ entries: AccessEntry[] }>('/account/access')).entries;

const accessPath = (id: string) => `/account/access/${encodeURIComponent(id)}`;

/** Counts from the next request of the AI or the program. */
export async function changePermission(id: string, permission: Permission): Promise<void> {
  await connection.send('PATCH', accessPath(id), { permission });
}

/** When it has ended already, for example in another tab, there is nothing left to do. */
export async function revokeAccess(id: string): Promise<void> {
  try {
    await connection.send('DELETE', accessPath(id));
  } catch (error) {
    if (!(error instanceof RequestError && error.code === 'not_found')) throw error;
  }
}

/** Returns the key, which is not shown again. Somebody else at an open browser cannot create one. */
export async function createAccessKey(
  name: string,
  permission: Permission,
  password: string,
): Promise<string> {
  const request = { name, permission, proof: await proveWith(password) };
  return (await connection.send<{ key: string }>('POST', '/account/keys', request)).key;
}
