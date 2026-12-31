import { APP_SCOPE, transact } from '@/data';
import { createRelationship, FALLBACK_RELATIONSHIP_TYPE_ID, type Id } from '@/domain';
import type { MapSupport } from '@/features/drawings';
import { connectionMenu, connectionTypeMenu, removeConnection } from '@/features/knowledge';
import { IS_WIKI } from '@/shared/config/space';
import { createLinkedConcept, openLinkPicker, type DrawnIn } from './link-picker';

/**
 * What a mindmap needs of the knowledge: finding and creating concepts, and connecting them. Used on a board and by the canvas that covers a text. A connection
 * belongs to the general history, because it is on every board.
 */
export const createMapSupport = ({
  topicIds,
  scope,
  otherScopes = [],
  openId,
}: DrawnIn & { otherScopes?: readonly string[]; openId?: Id }): MapSupport => ({
  scopes: [scope, ...otherScopes],
  ...(openId && { openId }),
  pickLink: (anchor, words, options) => openLinkPicker(anchor, { topicIds, scope }, words, options),
  createConcept: (title) => createLinkedConcept({ topicIds, scope }, title),
  // The Wiki has no connections, and the server would refuse one.
  connect: IS_WIKI ? null : connect,
  connectionKinds: (id) => connectionTypeMenu(id),
  connectionMenu: (id, anchor) => connectionMenu(id, anchor),
  removeConnection: (id) => removeConnection(id),
});

/** The user chooses the kind right afterwards. Nothing is created when they are connected in this way already. */
const connect = (sourceId: Id, targetId: Id): Id | null =>
  transact(
    { label: 'Connect concepts', scope: APP_SCOPE },
    (tx) =>
      tx
        .list('relationships')
        .find(
          (one) =>
            (one.sourceId === sourceId && one.targetId === targetId) ||
            (one.sourceId === targetId && one.targetId === sourceId),
        ) ?? createRelationship(tx, { sourceId, targetId, typeId: FALLBACK_RELATIONSHIP_TYPE_ID }),
  )?.id ?? null;
