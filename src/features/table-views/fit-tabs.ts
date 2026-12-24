export interface TabSizes {
  /** Width of the row that tabs may use. */
  room: number;
  /** Width of the button that lists the tabs without a place. */
  more: number;
  /** Width of every tab, in order. */
  tabs: readonly number[];
}

/**
 * Chooses the tabs that are shown in one line: as many from the start as fit, and always the
 * current one, last if it lies further back.
 */
export function fitTabs({ room, more, tabs }: TabSizes, current: number): number[] {
  const all = tabs.map((_, index) => index);
  if (tabs.reduce((sum, width) => sum + width, 0) <= room) return all;
  const shown: number[] = [];
  let left = room - more - (tabs[current] ?? 0);
  for (const index of all) {
    if (index !== current) left -= tabs[index]!;
    if (left < 0) break;
    shown.push(index);
  }
  return shown.includes(current) ? shown : [...shown, current];
}
