const SETTLE_TIME = 1500;

/**
 * Scrolls to an element and keeps it there while images above it are still loading. Ends as soon as the reader scrolls.
 * `content` is what contains everything that can still grow. Returns how to stop earlier.
 */
export function scrollTo(
  content: HTMLElement,
  element: HTMLElement,
  block: 'start' | 'center' = 'start',
): () => void {
  const align = () => element.scrollIntoView({ block });
  const observer = new ResizeObserver(align);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of ['wheel', 'pointerdown', 'keydown']) window.removeEventListener(type, stop);
  };
  const timer = setTimeout(stop, SETTLE_TIME);
  align();
  for (const child of content.children) observer.observe(child);
  for (const type of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(type, stop);
  return stop;
}
