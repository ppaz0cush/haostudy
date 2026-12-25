import { FALLBACK_RELATIONSHIP_TYPE_ID } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** The kind of connection used last; the next one usually is of the same kind. */
export const useLastConnection = createPersistedStore('last-connection', {
  typeId: z.string().catch(FALLBACK_RELATIONSHIP_TYPE_ID),
  outgoing: z.boolean().catch(true),
});
