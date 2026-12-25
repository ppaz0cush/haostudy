import type { IsoDateTime } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** Off until the user switches it on. The key is what an AI client has to know. */
export const useAiAccess = createPersistedStore(
  'ai-access',
  { enabled: z.boolean().catch(false), token: z.string().catch('') },
  { syncTabs: true },
);

/** Kept apart from the key, so that a call in one tab can never bring back an old key. */
export const useLastAiCall = createPersistedStore<{ at: IsoDateTime | null; tool: string }>(
  'ai-last-call',
  { at: z.string().nullable().catch(null), tool: z.string().catch('') },
  { syncTabs: true },
);

const createToken = (): string =>
  [...crypto.getRandomValues(new Uint8Array(24))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export const setAiAccess = (enabled: boolean): void =>
  useAiAccess.setState(({ token }) => ({ enabled, token: token || createToken() }));

/** Clients that use the old key lose access at once, in every open tab. */
export const renewAiKey = (): void => useAiAccess.setState({ token: createToken() });
