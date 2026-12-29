import type { WorkspaceSnapshot } from '@/contract';
import { COLLECTION_NAMES, type CollectionName, type Collections, type Id } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import type { Clock } from '../testing-clock';
import {
  computerWith,
  deliverMessages,
  onNoComputer,
  runIn,
  type Computer,
} from '../testing-computer';
import { openApp, type App } from '../testing-tabs';
import { createRoute, type Connection } from './network';
import { createRandom, type Random } from './random';
import { TypedWords, without, wordsIn } from './typed-words';
import { findStoredWords, findUnsavedWords } from './whereabouts';

export const COMPUTERS = [1, 2] as const;

export interface OpenTab {
  name: string;
  app: App;
  connection: Connection;
  /** It is waiting for something that the user has asked for. */
  isBusy: boolean;
  /** Gives the app what was typed in the open text, if there is something. */
  handOver: (() => void) | null;
  /** Its journal did not have space for everything when it was written the last time. */
  lacksSpace: boolean;
}

/**
 * What a step does to the texts that the tab does not show any more afterwards. Those that the user has replaced need
 * not be found again. By undoing, one gives up what was typed in this tab, but not what came from elsewhere. Whatever
 * is deleted must still be in the trash, the history or the versions.
 */
export type Effect = 'replaces' | 'undoes' | 'deletes';

export const listsOf = (app: App): { [K in CollectionName]: Collections[K][] } => {
  const state = app.useEntities.getState();
  const lists = COLLECTION_NAMES.map((name) => [name, [...state[name].values()]]);
  return Object.fromEntries(lists) as { [K in CollectionName]: Collections[K][] };
};

/** Everything that exists in a simulated history: the open tabs, the data they share, and what was typed so far. */
export class World {
  /** Decides what the user does. */
  readonly random: Random;
  /** Decides about everything else, so that a change in the app does not lead to a completely different history. */
  readonly luck: Random;
  readonly clock: Clock;
  readonly words = new TypedWords();
  /** What has happened, for people. */
  readonly lines: string[] = [];
  /** What must never happen. */
  readonly problems: string[] = [];
  tabs: OpenTab[] = [];
  /** Texts that a tab may have loaded, and who has written in them. */
  readonly authors = new Map<Id, Set<string>>();
  readonly drawings = new Set<Id>();
  /** Files that need not be found: added right before a crash, or not part of a backup that was restored. */
  readonly lostFiles = new Set<Id>();
  /** Questions that count reviews which came too late for a backup that was restored. */
  readonly aheadOfReviews = new Set<Id>();
  backup: WorkspaceSnapshot | null = null;
  #tabCount = 0;

  constructor(seed: number, clock: Clock) {
    this.random = createRandom(`steps ${seed}`);
    this.luck = createRandom(`luck ${seed}`);
    this.clock = clock;
    // A tab that the browser has put to sleep misses what the others tell it.
    deliverMessages((deliver) => {
      if (!this.luck.chance(0.02)) setTimeout(deliver, this.luck.below(30));
    });
  }

  log(text: string, by?: string): void {
    const seconds = (this.clock.now() / 1000).toFixed(3).padStart(9);
    this.lines.push(`${seconds}  ${by ? `${by}: ` : ''}${text}`);
  }

  wait(milliseconds: number): Promise<void> {
    return new Promise((resolve) => void setTimeout(resolve, milliseconds));
  }

  async open(computer: number): Promise<OpenTab> {
    const tab: OpenTab = {
      name: `tab ${++this.#tabCount} on computer ${computer}`,
      app: undefined as unknown as App,
      connection: 'works',
      isBusy: false,
      handOver: null,
      lacksSpace: false,
    };
    const travel = createRoute(this.luck, () => tab.connection);
    tab.app = await openApp({ on: computer, travel });
    const { journal, place } = tab.app;
    const { write } = journal;
    journal.write = (...content) => {
      const isSafe = write(...content);
      tab.lacksSpace = !isSafe && place.computer.storage.isLimited;
      return isSafe;
    };
    place.onReload = () => void onNoComputer(() => this.#reload(tab));
    this.tabs.push(tab);
    this.log('is open', tab.name);
    return tab;
  }

  noteAuthor(document: Id, name: string): void {
    this.authors.set(document, new Set([...(this.authors.get(document) ?? []), name]));
  }

  /** Something that the user does in a tab. Notes which texts have appeared there and which are gone. */
  act(tab: OpenTab, what: string, effect: Effect, action: () => unknown): void {
    // It was closed while the user was waiting for something.
    if (!tab.app.place.isOpen) return;
    const before = this.#wordsIn(tab);
    action();
    const after = this.#wordsIn(tab);
    const appeared = without(after, before);
    const gone = without(before, after);
    // What came from elsewhere is known already, except when a program or another tab has made it just now.
    this.words.add(appeared, { writer: tab.name, at: this.clock.now() });
    if (effect === 'replaces') this.words.release(gone);
    if (effect === 'undoes') this.words.release(gone.filter((word) => this.#isFrom(tab, word)));
    const changes = [
      appeared.length > 0 ? ` + ${appeared.join(' ')}` : '',
      gone.length > 0 ? ` - ${gone.join(' ')}` : '',
    ];
    this.log(`${what}${changes.join('')}`, tab.name);
  }

  /** The browser gives up at once. Only what was typed a moment ago may be lost, or what had no space. */
  async crash(tab: OpenTab): Promise<void> {
    const { app } = tab;
    const { computer } = app.place;
    const work = app.stopSaving();
    this.#remove(tab);
    this.log('crashes', tab.name);

    const stored = await findStoredWords();
    const safe = new Set([...stored, ...findUnsavedWords(computer)]);
    const latest = this.clock.now() - UI.journalDelay;
    const isExcused = (word: string) =>
      tab.lacksSpace || (this.words.originOf(word)?.at ?? 0) >= latest;
    const lost = without(wordsIn(work), safe).filter(isExcused);
    this.words.release(lost);
    for (const { table, id, value } of work.changes) {
      if (table === 'attachments' && value && isExcused(value.name)) this.lostFiles.add(id);
    }
    if (lost.length > 0) this.log(`  too late for ${lost.join(' ')}`);
  }

  /** Returns false when the browser warns about unsaved changes. The user stays then. */
  close(tab: OpenTab): boolean {
    tab.handOver?.();
    const { place } = tab.app;
    const leaving = new Event('beforeunload', { cancelable: true });
    if (!runIn(place, () => place.events.dispatchEvent(leaving))) {
      this.log('cannot be closed yet, because something is not safe', tab.name);
      return false;
    }
    runIn(place, () => place.events.dispatchEvent(new Event('pagehide')));
    this.#remove(tab);
    this.log('is closed', tab.name);
    return true;
  }

  /** The app asks for this when all data was replaced. */
  async #reload(tab: OpenTab): Promise<void> {
    this.log('has to start again', tab.name);
    const { computer } = tab.app.place;
    while (!this.close(tab)) {
      tab.isBusy = true;
      if (computer.storage.isLimited) this.giveSpace(computer);
      await this.wait(100);
    }
    await this.wait(this.luck.below(300));
    await this.open(computer.number);
  }

  giveSpace({ storage, number }: Computer): void {
    storage.limit(Infinity);
    this.log(`enough space on computer ${number}`);
  }

  #remove(tab: OpenTab): void {
    tab.app.close(this.luck.below(300));
    this.tabs = this.tabs.filter((other) => other !== tab);
  }

  /** What the user can see in a tab, or could by opening it. */
  #wordsIn({ app }: OpenTab): Set<string> {
    const documents = [...this.authors.keys()].map((id) => app.getCachedDocument(id)?.blocks);
    const drawings = [...this.drawings].map((id) => {
      const drawing = app.getCachedDrawing(id);
      return drawing && [drawing.content, drawing.conflicts];
    });
    return wordsIn([listsOf(app), documents, drawings]);
  }

  #isFrom = (tab: OpenTab, word: string): boolean => this.words.originOf(word)?.writer === tab.name;

  computers(): Computer[] {
    return COMPUTERS.map(computerWith);
  }
}
