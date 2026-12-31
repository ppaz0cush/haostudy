import type { Id, Template } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

export function createTemplate(
  tx: Tx,
  draft: Pick<Template, 'name'> & Partial<Pick<Template, 'id' | 'documentId' | 'topicIds'>>,
): Template {
  const now = nowIso();
  const template: Template = {
    id: draft.id ?? createId('tpl'),
    name: draft.name.trim(),
    documentId: draft.documentId ?? null,
    topicIds: draft.topicIds ?? [],
    order: lastPlace(tx.list('templates')),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('templates', template);
  return template;
}

export function updateTemplate(
  tx: Tx,
  id: Id,
  patch: Partial<Pick<Template, 'name' | 'documentId' | 'topicIds' | 'order'>>,
): void {
  tx.update('templates', id, { ...patch, updatedAt: nowIso() });
}

/** Texts that were started with it stay as they are. */
export function deleteTemplate(tx: Tx, id: Id): void {
  tx.remove('templates', id);
}
