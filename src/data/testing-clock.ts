import { AsyncLocalStorage } from 'node:async_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { vi } from 'vitest';
import { clockErrorHere, currentTab, runIn } from './testing-computer';

/**
 * Simulated time, for tests in which hours pass and that must always run in the same way. Time stands still while
 * anything is going on. When everything waits for a timer, it jumps to the next one. So the order of events does not depend
 * on how fast the computer is, and a delay of 30 seconds costs nothing.
 */
const TIMERS = ['setTimeout', 'setInterval', 'setImmediate'] as const;
const START = Date.parse('2026-01-01T08:00:00Z');
const RealDate = Date;
/** Promises continue within one turn of Node, and streams need a few. */
const QUIET_TURNS = 8;
/** Longer than anything that a test waits for, in simulated and in real milliseconds. */
const PATIENCE = 60 * 60_000;
const REAL_PATIENCE = 60_000;
/** Of the computer itself. Its date can jump by seconds, and this cannot. */
const realNow = performance.now.bind(performance);

let working = 0;
const outside = new AsyncLocalStorage<true>();

/**
 * For what other threads do, such as reading modules, and for long work of many steps. Nobody can tell when it is done,
 * so time has to stand still until then, or until it waits for a timer itself.
 */
export async function outsideOfTime<T>(work: () => Promise<T>): Promise<T> {
  working++;
  try {
    return await outside.run(true, work);
  } finally {
    working--;
  }
}

function pauseWork(task: () => void): () => void {
  working--;
  return () => {
    working++;
    task();
  };
}

async function comeToRest(): Promise<void> {
  const latest = realNow() + REAL_PATIENCE;
  for (let quiet = 0; quiet < QUIET_TURNS; quiet++) {
    await nextTurn();
    if (working > 0) quiet = 0;
    if (realNow() > latest) throw new Error('This would never end');
  }
}

export interface Clock {
  /** Milliseconds since the start. */
  now: () => number;
  /** Lets time pass until this is done. */
  until: <T>(task: Promise<T>) => Promise<T>;
  pass: (milliseconds: number) => Promise<void>;
}

/** From now on, time only passes when the clock is told to. Timers of a tab end with it, like in a browser. */
export function simulateTime(): Clock {
  vi.useFakeTimers({
    toFake: [...TIMERS, 'clearTimeout', 'clearInterval', 'clearImmediate', 'performance'],
  });
  for (const name of TIMERS) {
    const start = globalThis[name] as (task: () => void, delay?: number) => unknown;
    // Only the databases use it, and the other tabs would wait forever for a transaction that does not end.
    const isOfBrowser = name === 'setImmediate';
    const startHere = (task: () => void, delay?: number) => {
      const tab = currentTab();
      const next = outside.getStore() && name === 'setTimeout' ? pauseWork(task) : task;
      return start(() => (tab.isOpen || isOfBrowser) && runIn(tab, next), delay);
    };
    Object.assign(globalThis, { [name]: startHere });
  }
  const began = performance.now();
  const now = () => performance.now() - began;
  const today = () => Math.floor(START + now() + clockErrorHere());
  vi.stubGlobal(
    'Date',
    new Proxy(RealDate, {
      get: (date, name) => (name === 'now' ? today : Reflect.get(date, name)),
      construct: (date, values, self) =>
        Reflect.construct(date, values.length > 0 ? values : [today()], self) as Date,
    }),
  );

  const until: Clock['until'] = async (task) => {
    const latest = now() + PATIENCE;
    let isDone = false;
    const settled = task.finally(() => (isDone = true));
    // Whoever called this hears about a failure below, and until then nobody else is listening.
    settled.catch(() => {});
    for (;;) {
      await comeToRest();
      if (isDone) return settled;
      if (vi.getTimerCount() === 0 || now() > latest) throw new Error('This would never end');
      vi.advanceTimersToNextTimer();
    }
  };
  return {
    now,
    until,
    pass: (milliseconds) =>
      until(new Promise<void>((resolve) => void setTimeout(resolve, milliseconds))),
  };
}
