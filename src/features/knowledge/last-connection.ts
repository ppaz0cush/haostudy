import { FALLBACK_RELATIONSHIP_TYPE_ID } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

/** The kind of connection used last; the next one usually is of the same kind. */
export const useLastConnection = createPersistedStore('last-connection', {
  typeId: FALLBACK_RELATIONSHIP_TYPE_ID,
  outgoing: true,
});
