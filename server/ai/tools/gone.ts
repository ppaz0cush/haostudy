/** Why no tool draws: docs/decisions/0017-only-the-user-draws.md */
export const ONLY_THE_USER_DRAWS =
  'Only the user makes boards, places concepts on them, draws and connects concepts, in the app, because he learns by it. Tell him so, read what is there (fetch, get_graph), and say what is missing, what does not fit, and what he could draw or connect next';

/**
 * Tools that there were until December 2026. ChatGPT and others keep the list as it was when the user connected them, so they may still ask for these. They get the
 * reason, which they can tell him.
 */
export const GONE: ReadonlySet<string> = new Set([
  'create_graph',
  'save_connections',
  'save_drawing',
]);
