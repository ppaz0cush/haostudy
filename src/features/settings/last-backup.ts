import type { IsoDateTime } from '@/domain';
import { createPersistedStore } from '@/shared/lib/persisted-store';

export const useLastBackup = createPersistedStore<{ at: IsoDateTime | null }>('last-backup', {
  at: null,
});
