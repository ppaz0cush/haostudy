/** How long an attempt has taken, and when that was last measured. Null while nobody is writing. */
export interface AttemptClock {
  seconds: number;
  seenAt: number | null;
}

/** Longer than a reload or a crash takes, and shorter than a break that the user would not count. */
const LONGEST_GAP = 2 * 60_000;

/**
 * Measures again. Only time in which somebody looked at the attempt counts: a reload does, a night does not. A clock of
 * the computer that jumps back does no harm.
 */
export function advanceClock({ seconds, seenAt }: AttemptClock, now: number): AttemptClock {
  const gap = seenAt === null ? 0 : now - seenAt;
  const counts = gap > 0 && gap <= LONGEST_GAP;
  return { seconds: counts ? seconds + gap / 1000 : seconds, seenAt: now };
}
