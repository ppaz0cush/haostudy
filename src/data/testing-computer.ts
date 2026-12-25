import { AsyncLocalStorage } from 'node:async_hooks';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';

/**
 * Computers with a browser each, for tests that need several of them in one process. Tabs find the storage, the locks and
 * the files of their own computer behind the usual global names, because `here` remembers for whom the code is running.
 */
export interface Computer {
  readonly number: number;
  readonly storage: ComputerStorage;
  /** Its databases, which are for files that are not saved yet. */
  readonly databases: IDBFactory;
  /** What it remembers of the workspace. It only holds text, like the one of a browser. */
  copy: string | null;
  locks: Lock[];
  channels: Channel[];
  /** How far its clock is ahead of the right time, in milliseconds. */
  clockError: number;
}

interface Lock {
  name: string;
  owner: Tab;
}

export interface Tab {
  readonly computer: Computer;
  /** What the browser tells the page, for example that it is about to be closed. */
  events: EventTarget;
  isOpen: boolean;
  isVisible: boolean;
  /** Called when the page asks to be loaded again. */
  onReload: () => void;
}

/** The same as in all unit tests (`setup-unit.ts`), but it can be full. */
const MemoryStorage = localStorage.constructor as new () => Storage;
class ComputerStorage extends MemoryStorage {
  #space = Infinity;

  /** Leaves room for this many more characters. */
  limit(room: number): void {
    this.#space = this.#used() + room;
  }
  get isLimited(): boolean {
    return this.#space < Infinity;
  }
  override setItem(key: string, text: string): void {
    if (this.#used(key) + text.length > this.#space) {
      throw new DOMException('The storage is full', 'QuotaExceededError');
    }
    super.setItem(key, text);
  }
  #used(except?: string): number {
    const others = Object.entries(this).filter(([key]) => key !== except);
    return others.reduce((sum, [, text]) => sum + String(text).length, 0);
  }
}

const here = new AsyncLocalStorage<Tab>();
let computers = new Map<number, Computer>();

export function computerWith(number: number): Computer {
  const existing = computers.get(number);
  if (existing) return existing;
  const computer: Computer = {
    number,
    storage: new ComputerStorage(),
    databases: new IDBFactory(),
    copy: null,
    locks: [],
    channels: [],
    clockError: 0,
  };
  computers.set(number, computer);
  return computer;
}

export const createTab = (computer: Computer): Tab => ({
  computer,
  events: new EventTarget(),
  isOpen: true,
  isVisible: true,
  onReload: () => {},
});

/** For the test itself, which looks into the storage of the first computer. */
let nobody = createTab(computerWith(1));
export const currentTab = (): Tab => here.getStore() ?? nobody;

/** Servers and the user know what time it is, even when a computer does not. */
export function clockErrorHere(): number {
  const tab = currentTab();
  return tab === nobody ? 0 : tab.computer.clockError;
}

export const runIn = <T>(tab: Tab, task: () => T): T => here.run(tab, task);
/** For what goes on when the tab that has asked for it is closed. */
export const onNoComputer = <T>(task: () => T): T => runIn(nobody, task);

/** The same object, but whatever is called through it runs in this tab. */
export function within<T extends object>(tab: Tab, api: T): T {
  return new Proxy(api, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name);
      const isApi = typeof value === 'function' || isPlainObject(value);
      return isApi ? within(tab, value) : value;
    },
    apply: (target, self, values) =>
      runIn(tab, () => Reflect.apply(target as () => unknown, self, values)),
  });
}

const isPlainObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/**
 * It does not hear anything from now on. Letting go of the listeners also matters for the memory, because Node keeps
 * every context in which a file was read, and through them the whole app would stay.
 */
export function endTab(tab: Tab): void {
  const { computer } = tab;
  tab.isOpen = false;
  tab.events = new EventTarget();
  tab.onReload = () => {};
  computer.channels = computer.channels.filter((channel) => !channel.isOf(tab));
}

/** Gives back what it had reserved, as a browser does when a tab is closed or crashes. */
export function releaseLocks(tab: Tab): void {
  const { computer } = tab;
  computer.locks = computer.locks.filter(({ owner }) => owner !== tab);
}

type Granted = (lock: object | null) => unknown;

async function requestLock(
  name: string,
  { ifAvailable }: { ifAvailable?: boolean },
  callback: Granted,
): Promise<void> {
  const owner = currentTab();
  const { computer } = owner;
  if (ifAvailable && computer.locks.some((lock) => lock.name === name)) {
    await callback(null);
    return;
  }
  const lock: Lock = { name, owner };
  computer.locks.push(lock);
  await callback(lock);
  computer.locks = computer.locks.filter((other) => other !== lock);
}

/** Decides when a message between two tabs arrives, and whether it does. */
export type Delivery = (deliver: () => void) => void;
let delivery: Delivery;

/** Tabs on different computers do not hear each other. */
class Channel {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly #name: string;
  readonly #tab = currentTab();
  constructor(name: string) {
    this.#name = name;
    this.#tab.computer.channels.push(this);
  }
  isOf(tab: Tab): boolean {
    return this.#tab === tab;
  }
  postMessage(message: unknown): void {
    for (const other of this.#tab.computer.channels) {
      if (other === this || other.#name !== this.#name) continue;
      const data = structuredClone(message);
      runIn(other.#tab, () => delivery(() => other.onmessage?.({ data })));
    }
  }
  close(): void {
    const { computer } = this.#tab;
    computer.channels = computer.channels.filter((other) => other !== this);
  }
}

const listenTo = (type: string, listener: EventListener) =>
  currentTab().events.addEventListener(type, listener);

/** Replaces all computers with new ones, and what a page finds in a browser with what belongs to them. */
export function resetComputers(): void {
  computers = new Map();
  nobody = createTab(computerWith(1));
  delivery = (deliver) => void setTimeout(deliver);
  define('localStorage', () => currentTab().computer.storage);
  define('indexedDB', () => currentTab().computer.databases);
  vi.stubGlobal('BroadcastChannel', Channel);
  vi.stubGlobal('document', {
    addEventListener: listenTo,
    get visibilityState() {
      return currentTab().isVisible ? 'visible' : 'hidden';
    },
  });
  vi.stubGlobal('window', {
    addEventListener: listenTo,
    location: { reload: () => currentTab().onReload() },
    get localStorage() {
      return localStorage;
    },
  });
  vi.stubGlobal('navigator', {
    locks: {
      request: requestLock,
      query: async () => ({ held: currentTab().computer.locks }),
    },
  });
}

const define = (name: string, get: () => object) =>
  Object.defineProperty(globalThis, name, { configurable: true, get });

export const deliverMessages = (how: Delivery): void => {
  delivery = how;
};
