import { useEffect } from 'react';
import { transact, useEntities } from '@/data';
import { advanceClock, updateAttempt, type AttemptClock, type Id } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

const TICK = 1000;
/** A crash is no loss, because the browser remembers every second. This is for another computer. */
const SECONDS_BETWEEN_SAVES = 60;
/** What a design problem gets in most interviews. */
const USUAL_MINUTES = 45;

interface AttemptClocks {
  /** Only of attempts that are open, or were when the browser was closed. */
  clocks: Readonly<Record<Id, AttemptClock>>;
  /** How long the next attempt should take. Null: as long as it takes. */
  plannedMinutes: number | null;
}

export const useAttemptClocks = createPersistedStore<AttemptClocks>(
  'attempt-clock',
  {
    clocks: z
      .record(z.string(), z.object({ seconds: z.number(), seenAt: z.number().nullable() }))
      .catch({}),
    plannedMinutes: z.number().positive().nullable().catch(USUAL_MINUTES),
  },
  { syncTabs: true },
);

const clockOf = (id: Id) => useAttemptClocks.getState().clocks[id];
const storedSeconds = (id: Id) => useEntities.getState().attempts.get(id)?.seconds ?? 0;

const note = (id: Id, clock: AttemptClock) =>
  useAttemptClocks.setState(({ clocks }) => ({ clocks: { ...clocks, [id]: clock } }));

/** From now on, the time that is stored with the attempt counts. */
export const forgetClock = (id: Id): void =>
  useAttemptClocks.setState(({ clocks }) => ({
    clocks: Object.fromEntries(Object.entries(clocks).filter(([key]) => key !== id)),
  }));

function save(id: Id, elapsed: number): void {
  const seconds = Math.floor(elapsed);
  if (seconds === storedSeconds(id)) return;
  transact({ label: 'Time attempt', undoable: false }, (tx) => {
    // It may have been thrown away.
    if (tx.get('attempts', id)) updateAttempt(tx, id, { seconds });
  });
}

/** Counts as long as the component is there. Returns whole seconds. */
export function useRunningClock(id: Id): number {
  useEffect(() => {
    const noted = clockOf(id);
    const stored = storedSeconds(id);
    // Somebody may have gone on with it on another computer.
    const isLatest = noted !== undefined && noted.seconds >= stored;
    const { seconds } = advanceClock(
      isLatest ? noted : { seconds: stored, seenAt: null },
      Date.now(),
    );
    // While the page is open, the time comes from a clock that nobody can set.
    let clock: AttemptClock = { seconds, seenAt: performance.now() };

    const tick = () => {
      const next = advanceClock(clock, performance.now());
      // Another tab with this attempt counts the same time, not some more.
      clock = { ...next, seconds: Math.max(next.seconds, clockOf(id)?.seconds ?? 0) };
      note(id, { seconds: clock.seconds, seenAt: Date.now() });
    };
    tick();
    const timer = setInterval(() => {
      tick();
      if (clock.seconds - storedSeconds(id) >= SECONDS_BETWEEN_SAVES) save(id, clock.seconds);
    }, TICK);
    return () => {
      clearInterval(timer);
      tick();
      save(id, clock.seconds);
      forgetClock(id);
    };
  }, [id]);
  return useAttemptClocks((state) => Math.floor(state.clocks[id]?.seconds ?? storedSeconds(id)));
}
