/** Sizes and timings that are likely to be tuned. Colors and type live in styles/tokens.css. */
export const UI = {
  sidebar: { width: 232, min: 180, max: 380 },
  peekPanel: { width: 560, min: 380, max: 1100 },
  table: { rowHeight: { compact: 30, comfortable: 38 }, headerHeight: 30, overscan: 12 },
  picker: { maxOptions: 80 },
  toastDuration: 6000,
  /** Pause in typing after which an edited document is handed to the persistence queue. */
  documentSaveDelay: 350,
  /** The same for drawings, which are larger. */
  drawingSaveDelay: 800,
  /** Pause after the last change before a batch is written. */
  persistDelay: 250,
  saveRetry: { initialDelay: 1000, maxDelay: 30_000 },
} as const;
