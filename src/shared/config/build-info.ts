declare const HAOSTUDY_BUILD: { commit: string; builtAt: string };

/** Which version is running. `vite.config.ts` fills it in, for development when the server starts. */
export const BUILD = HAOSTUDY_BUILD;
