import type { StorageUse } from '@/contract';
import { connection } from './account';

export type { StorageUse };

/** How much space everything takes on the server, compared with what is free. */
export const readStorageUse = (): Promise<StorageUse> => connection.get<StorageUse>('/storage');
