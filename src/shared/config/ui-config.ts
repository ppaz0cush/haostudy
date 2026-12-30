/** Sizes and timings that are likely to be tuned. Colors and type live in styles/tokens.css. */
export const UI = {
  sidebar: { width: 232, min: 180, max: 380 },
  peekPanel: { width: 560, min: 380, max: 1100 },
  table: { rowHeight: { compact: 30, comfortable: 38 }, headerHeight: 30, overscan: 12 },
  /** On a board. The height applies until a card has been seen. */
  cards: { estimatedHeight: 84, gap: 6, overscan: 4 },
  picker: { maxOptions: 80 },
  toastDuration: 6000,
  /** Pause in typing after which an edited document is handed to the persistence queue. */
  documentSaveDelay: 350,
  /** The same for drawings, which are larger. */
  drawingSaveDelay: 800,
  /** How long a canvas has to rest until its place and zoom are remembered. Storing that in every frame would slow the movement down. */
  viewportSaveDelay: 300,
  /** Without any pause, what was typed or drawn is handed over after this time. A crash before that would lose it. */
  longestInputDelay: 2000,
  /** Pause after the last change before a batch is sent, and how long it can wait while changes never pause. */
  persistDelay: 1000,
  longestPersistDelay: 8000,
  /** Until then, unsaved changes are only in memory. After that, they survive a crash of the tab, and seconds later one of the browser. */
  journalDelay: 200,
  saveRetry: { initialDelay: 1000, maxDelay: 30_000, refusedDelay: 5 * 60_000 },
  /**
   * How often a visible tab asks what an AI or another computer has changed. Until then it shows what was before, also an
   * old picture of a drawing. Each question is a request, but reads only one row.
   */
  checkInterval: 10_000,
  /** The same for lists that are read as a whole each time, such as that of the connected AIs. */
  recheckInterval: 30_000,
  /** How often texts like "5m ago" look at the clock. */
  relativeTimeInterval: 15_000,
} as const;
