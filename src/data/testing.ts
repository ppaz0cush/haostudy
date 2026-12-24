import { COLLECTION_NAMES, createConcept, createQuestion, type Concept } from '@/domain';
import type { WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
import { transact } from './transactions';

/** Helpers for tests of any module that works with workspace data. */
export const emptySnapshot = (
  collections: Partial<WorkspaceCollections> = {},
): WorkspaceSnapshot => ({
  collections: {
    ...(Object.fromEntries(
      COLLECTION_NAMES.map((name) => [name, []]),
    ) as unknown as WorkspaceCollections),
    ...collections,
  },
  documents: [],
  attachments: [],
});

export const addConcept = (title: string, patch: Partial<Concept> = {}): Concept =>
  transact({ label: 'Add concept' }, (tx) => createConcept(tx, { ...patch, title }));

export const addQuestion = (
  title: string,
  patch: Parameters<typeof createQuestion>[1] | object = {},
) => transact({ label: 'Add question' }, (tx) => createQuestion(tx, { ...patch, title }));
