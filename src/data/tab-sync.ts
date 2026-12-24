import { COLLECTION_NAMES, type CollectionName } from '@/domain';
import { receiveDocument } from './documents';
import { receiveDrawing } from './drawings';
import { applyEntityChanges, type EntityChange } from './entity-store';
import type { SavedBatch, StorageChange, UnsavedChange } from './gateway/types';
import { isSame, resolveChange } from './merge';
import { onChangesSaved, persistence } from './persistence';

type Message = { workspaceId: string } & (({ type: 'saved' } & SavedBatch) | { type: 'replaced' });

/** Held by every open tab. Unlike messages, it also tells about tabs that the browser froze. */
const TAB_LOCK = 'haostudy-tab';

const isCollection = (table: string): table is CollectionName =>
  (COLLECTION_NAMES as readonly string[]).includes(table);

let channel: BroadcastChannel | null = null;
/** The latest revision of each record that this tab has seen. Messages can arrive late. */
const revisions = new Map<string, number>();

/** Returns only what is newer than what this tab knows already. */
function takeNewer({ revision, changes }: SavedBatch): StorageChange[] {
  return changes.filter(({ table, id }) => {
    const key = `${table}:${id}`;
    if ((revisions.get(key) ?? 0) >= revision) return false;
    revisions.set(key, revision);
    return true;
  });
}

/**
 * Listens to other tabs. Messages are held back until `start`, so that nothing is missed while
 * the workspace is still loading.
 */
export function openTabChannel(): {
  start: (options: { workspaceId: string; loadedRevision: number; onReplaced: () => void }) => void;
} {
  channel = new BroadcastChannel('haostudy');
  void navigator.locks.request(TAB_LOCK, { mode: 'shared' }, () => new Promise(() => {}));
  const early: Message[] = [];
  let handle = (message: Message): void => void early.push(message);
  channel.onmessage = ({ data }: MessageEvent<Message>) => handle(data);

  return {
    start({ workspaceId, loadedRevision, onReplaced }) {
      handle = (message) => {
        const isOurs = message.workspaceId === workspaceId;
        if (message.type === 'replaced') {
          // A tab that was opened in between shows the new data already.
          if (!isOurs) onReplaced();
        } else if (isOurs && message.revision > loadedRevision) applyRemoteChanges(message);
      };
      early.splice(0).forEach(handle);
      onChangesSaved((saved, sent) => {
        adoptMergedRecords(saved, sent);
        const changes = saved.changes.filter((change) => change.table !== 'attachments');
        channel?.postMessage({ type: 'saved', workspaceId, ...saved, changes } satisfies Message);
      });
    },
  };
}

/** Tells other tabs that the workspace with this id is the current one now. */
export const announceReplacement = (workspaceId: string): void =>
  channel?.postMessage({ type: 'replaced', workspaceId } satisfies Message);

export async function isOnlyTab(): Promise<boolean> {
  const { held = [] } = await navigator.locks.query();
  return held.filter(({ name }) => name === TAB_LOCK).length <= 1;
}

/** Shows what other tabs saved. A record with unsaved changes here is merged and saved again. */
export function applyRemoteChanges(saved: SavedBatch): void {
  show(
    takeNewer(saved).map((change) => {
      const local = persistence.get(change.table, change.id);
      if (!local) return change;
      const value = resolveChange(local, change.value);
      if (isSame(value, change.value)) {
        persistence.drop(change.table, change.id);
        return change;
      }
      const { table, id, at } = local;
      const base = change.value ?? undefined;
      persistence.rebase({ table, id, at, value, base } as UnsavedChange);
      return { ...change, value } as StorageChange;
    }),
  );
}

/** Saving may have combined a record with changes from another tab; show the result here, too. */
function adoptMergedRecords(saved: SavedBatch, sent: readonly UnsavedChange[]): void {
  const sentValues = new Map(sent.map(({ table, id, value }) => [`${table}:${id}`, value]));
  show(
    takeNewer(saved).filter(
      ({ table, id, value }) =>
        value !== sentValues.get(`${table}:${id}`) && !persistence.get(table, id),
    ),
  );
}

function show(changes: readonly StorageChange[]): void {
  const entityChanges: Pick<EntityChange, 'collection' | 'id' | 'after'>[] = [];
  for (const { table, id, value } of changes) {
    if (table === 'documents') receiveDocument(id, value);
    else if (table === 'drawings') receiveDrawing(id, value);
    else if (isCollection(table)) {
      entityChanges.push({ collection: table, id, after: value ?? undefined } as EntityChange);
    }
  }
  if (entityChanges.length > 0) applyEntityChanges(entityChanges);
}
