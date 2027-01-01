import { currentSchemaVersion, migrateChange } from '@/contract';
import type { Id } from '@/domain';
import type { UnsavedChange } from '../gateway/types';
import {
  forgetUnsavedFiles,
  readUnsavedFiles,
  storeUnsavedFile,
  type UnsavedFile,
} from './unsaved-files';

/** Another one than the app before Tech and Life had, whose changes this one cannot read (`from-before.ts`). */
const PREFIX = 'haostudy:changes:';
/** A page that is reloaded can take a moment to let go of its journal. */
const PATIENCE = { attempts: 5, delay: 150 };
const ownKey = `${PREFIX}${Math.random().toString(36).slice(2)}`;
let ownWorkspaceId = '';
/** Journals of closed tabs whose changes this tab is saving now. They go once the own journal has them. */
const adopted = new Set<string>();
/** Files of this tab that are in the database for unsaved files, or on their way. */
const files = new Map<Id, 'storing' | 'stored' | 'failed'>();

interface JournalEntry {
  /** Of the data format. */
  version: number;
  workspaceId: string;
  entries: UnsavedChange[];
  /** Edits that were overruled, and are not noted in the history yet. */
  lost: UnsavedChange[];
}

export interface JournalContent {
  /** Identifies what was read; pass the content to `adopt` or `leave`. */
  key: string;
  workspaceId: string;
  changes: UnsavedChange[];
  lost: UnsavedChange[];
}

const isFile = (change: UnsavedChange): change is UnsavedChange & { table: 'attachments' } =>
  change.table === 'attachments' && change.value !== null;

function tryToStore(key: string, content: Omit<JournalEntry, 'version'>): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ version: currentSchemaVersion(), ...content }));
    return true;
  } catch {
    return false;
  }
}

/** Keeps the database for unsaved files in step with the changes that wait. */
function secureFiles(changes: readonly UnsavedChange[]): void {
  const current = new Set(changes.map(({ id }) => id));
  const saved = [...files.keys()].filter((id) => !current.has(id));
  if (saved.length > 0) {
    for (const id of saved) files.delete(id);
    forgetUnsavedFiles(saved).catch(console.warn);
  }
  for (const change of changes) {
    if (!isFile(change) || !change.value || files.has(change.id)) continue;
    const { id, at, value: file } = change;
    files.set(id, 'storing');
    storeUnsavedFile({ id, owner: ownKey, workspaceId: ownWorkspaceId, at, file }).then(
      () => files.has(id) && files.set(id, 'stored'),
      (error: unknown) => {
        console.warn(error);
        files.set(id, 'failed');
      },
    );
  }
}

/** Reserves a journal for this tab. Null when the tab that writes it is still open. */
function reserve(key: string): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(key, { ifAvailable: true }, async (granted) => {
        if (granted) await new Promise<void>((release) => resolve(release));
        else resolve(null);
      })
      .catch(reject);
  });
}

async function reservePatiently(key: string): Promise<(() => void) | null> {
  for (let attempt = 1; ; attempt++) {
    const release = await reserve(key);
    if (release || attempt === PATIENCE.attempts) return release;
    await new Promise((resolve) => setTimeout(resolve, PATIENCE.delay));
  }
}

function parse(key: string, text: string | null): JournalContent | null {
  if (text === null) return null;
  try {
    const { version, workspaceId, entries, lost } = JSON.parse(text) as JournalEntry;
    if (version > currentSchemaVersion())
      throw new Error(`Written by a newer version (${version})`);
    const upgrade = (change: UnsavedChange) => migrateChange(change, version);
    return { key, workspaceId, changes: entries.map(upgrade), lost: lost.map(upgrade) };
  } catch (error) {
    // It stays, because a later version may understand it.
    console.warn(error);
    return null;
  }
}

/** Without them, the text can still be recovered. */
const readFiles = (): Promise<UnsavedFile[]> =>
  readUnsavedFiles().catch((error: unknown) => {
    console.warn(error);
    return [];
  });

const releases = new Map<string, () => void>();

/**
 * Unsaved changes, kept synchronously in localStorage from shortly after they are made until they are on the
 * server. The next start replays what a closed or crashed tab has left. New files go into a database, because they
 * are too large for this. When there is not enough space, the smallest changes go first, so that a huge drawing
 * cannot keep text from being secured.
 */
export const journal = {
  key: ownKey,

  /**
   * Names the workspace that the changes of this tab belong to. From now on, other tabs can see that this tab
   * is open and leave its journal alone. Otherwise both would save the same text, and it would be there twice.
   */
  open(workspaceId: string): void {
    ownWorkspaceId = workspaceId;
    void reserve(ownKey);
  },

  /** Returns whether everything that matters would survive if the page was closed now. */
  write(changes: readonly UnsavedChange[], lost: readonly UnsavedChange[] = []): boolean {
    secureFiles(changes);
    const entries = changes.filter((change) => !isFile(change));
    const filesAreSafe = changes.every(
      (change) => !isFile(change) || change.isDerived || files.get(change.id) === 'stored',
    );
    const store = (list: UnsavedChange[]) =>
      tryToStore(ownKey, { workspaceId: ownWorkspaceId, entries: list, lost: [...lost] });
    const isEmpty = entries.length === 0 && lost.length === 0;
    if (isEmpty) localStorage.removeItem(ownKey);
    if (isEmpty || store(entries)) {
      for (const key of adopted) localStorage.removeItem(key);
      adopted.clear();
      return filesAreSafe;
    }
    const bySize = entries
      .map((entry) => ({ entry, size: JSON.stringify(entry).length }))
      .toSorted((a, b) => a.size - b.size)
      .map(({ entry }) => entry);
    while (bySize.pop() && bySize.length > 0) if (store(bySize)) break;
    return false;
  },

  /** Exactly as it was written, for when it cannot be understood. */
  readRaw(): { key: string; text: string }[] {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
    return keys.map((key) => ({ key, text: localStorage.getItem(key) ?? '' }));
  },

  /**
   * What closed tabs have left, and how many of them have left something that nobody can read. It is reserved for this tab until `leave`
   * is called, or until the tab is closed.
   */
  async takeAbandoned(): Promise<{ contents: JournalContent[]; unreadable: number }> {
    const keys = new Set([
      ...this.readRaw().map(({ key }) => key),
      ...(await readFiles()).map(({ owner }) => owner),
    ]);
    keys.delete(ownKey);
    const taken = new Map<string, () => void>();
    for (const key of keys) {
      const release = await reservePatiently(key);
      if (release) taken.set(key, release);
    }
    // Once more, because a tab that was still open until now may have stored another one.
    const unsavedFiles = taken.size > 0 ? await readFiles() : [];
    const contents: JournalContent[] = [];
    let unreadable = 0;
    for (const [key, release] of taken) {
      const own = unsavedFiles.filter(({ owner }) => owner === key);
      const text = localStorage.getItem(key);
      const content = parse(key, text);
      // Files without a journal are the last thing that a tab was saving.
      const workspaceId = content?.workspaceId ?? own.at(-1)?.workspaceId;
      if ((text !== null && !content) || workspaceId === undefined) {
        if (text !== null) unreadable++;
        release();
        continue;
      }
      releases.set(key, release);
      const changes = own.map(({ id, at, file }): UnsavedChange => ({
        table: 'attachments',
        id,
        at,
        value: file,
      }));
      contents.push({
        key,
        workspaceId,
        lost: content?.lost ?? [],
        changes: [...changes, ...(content?.changes ?? [])],
      });
    }
    return { contents, unreadable };
  },

  /** Call when the changes are in the queue of this tab. Those in `except` stay for a later attempt. */
  adopt(content: JournalContent, except: ReadonlySet<UnsavedChange>): void {
    const { key, workspaceId, changes } = content;
    // They stay where they are until they are saved, or until it turns out that they were saved already.
    for (const { id } of changes.filter(isFile)) files.set(id, 'stored');
    const entries = changes.filter((change) => except.has(change) && !isFile(change));
    if (entries.length === 0) {
      adopted.add(key);
      return;
    }
    // Without space for the shorter one, the longer one stays.
    tryToStore(key, { workspaceId, entries, lost: [] });
    this.leave(content);
  },

  /** Another tab may look at it later. */
  leave({ key }: JournalContent): void {
    releases.get(key)?.();
    releases.delete(key);
  },
};
