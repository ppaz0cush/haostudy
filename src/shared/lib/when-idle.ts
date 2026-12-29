/** For work that nobody waits for: does it once the browser has nothing else to do, or after `timeout` ms. Returns how to call it off. */
export function whenIdle(task: () => void, timeout = 10_000): () => void {
  if ('requestIdleCallback' in globalThis) {
    const id = requestIdleCallback(task, { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(task);
  return () => clearTimeout(id);
}

/** Lets the browser draw and react to the user before the next long piece of work, so that both together do not stop the page. */
export async function letBrowserDraw(): Promise<void> {
  if ('scheduler' in globalThis) await (scheduler as { yield?: () => Promise<void> }).yield?.();
}
