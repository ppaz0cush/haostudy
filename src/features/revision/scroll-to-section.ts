const SETTLE_TIME = 1500;

/**
 * Scrolls to a section and keeps it there while images above it are still loading. Ends as soon
 * as the reader scrolls.
 */
export function scrollToSection(scroller: HTMLElement, section: HTMLElement): void {
  const align = () => section.scrollIntoView({ block: 'start' });
  const observer = new ResizeObserver(align);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of ['wheel', 'pointerdown', 'keydown']) window.removeEventListener(type, stop);
  };
  const timer = setTimeout(stop, SETTLE_TIME);
  align();
  for (const child of scroller.children) observer.observe(child);
  for (const type of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(type, stop);
}
