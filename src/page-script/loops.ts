/** So often, and so soon one after the other. */
const MOST = 4;
const SOON = 10_000;

const MARK = 'haostudy';
const ENTRY = /^haostudy:(\d+):(\d+)$/;

/**
 * Some pages load themselves again when a choice changes, such as the language. Filling in that choice would do the same, and then it would be filled in again, without an end. So the page
 * leaves a note for the next one in the same tab. Chromium keeps the name of a window for that, and Firefox and Safari the state of its history; each of them forgets the other one.
 */
function readNote(): { count: number; at: number } {
  const state = (window.history.state as Record<string, unknown> | null)?.[MARK];
  const [, count = 0, at = 0] = ENTRY.exec(typeof state === 'string' ? state : window.name) ?? [];
  return { count: Number(count), at: Number(at) };
}
function writeNote(note: string): void {
  // Both belong to the page, if it uses them.
  if (window.name === '' || ENTRY.test(window.name)) window.name = note;
  const state = window.history.state as Record<string, unknown> | null;
  if (state === null || MARK in state)
    window.history.replaceState(note ? { [MARK]: note } : null, '');
}

/** Whether filling in has loaded this page again and again. Then nothing is filled in this time. */
export function createLoopGuard(): {
  isLooping: boolean;
  noteFilling: () => void;
  noteUser: () => void;
} {
  const { count, at } = readNote();
  const before = Date.now() - at < SOON ? count : 0;
  let hasNoted = false;
  return {
    isLooping: before >= MOST,
    noteFilling: () => {
      hasNoted = true;
      writeNote(`haostudy:${before + 1}:${Date.now()}`);
    },
    /** Whoever does something there himself, such as pressing F5, is no loop. */
    noteUser: () => {
      if (hasNoted) writeNote('');
      hasNoted = false;
    },
  };
}
