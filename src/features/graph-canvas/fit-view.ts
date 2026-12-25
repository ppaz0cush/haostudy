/** How "Fit to screen" behaves everywhere. */
export const FIT_VIEW = { padding: 40, maxZoom: 1.1, duration: 220 } as const;

/** Without animation: a canvas that still moves when it can be seen makes the first click miss. */
export const FIRST_VIEW = { ...FIT_VIEW, duration: 0 } as const;
