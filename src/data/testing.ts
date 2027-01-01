import { createConcept, type Concept } from '@/domain';
import { transact } from './transactions';

/** Helpers for tests of any module that works with workspace data. */
export const addConcept = (title: string, patch: Partial<Concept> = {}): Concept =>
  transact({ label: 'Add concept' }, (tx) => createConcept(tx, { ...patch, title }));
