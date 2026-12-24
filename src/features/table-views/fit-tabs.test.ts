import { describe, expect, it } from 'vitest';
import { fitTabs } from './fit-tabs';

const tabs = [100, 80, 120, 60, 90];
const fit = (room: number, current = 0) => fitTabs({ room, more: 50, tabs }, current);

describe('fitTabs', () => {
  it('shows every tab when they fit, without keeping space for the list', () => {
    expect(fit(450)).toEqual([0, 1, 2, 3, 4]);
    expect(fit(449)).toEqual([0, 1, 2, 3]);
  });

  it('keeps the order and stops at the first tab without a place', () => {
    expect(fit(300)).toEqual([0, 1]);
  });

  it('always shows the current tab, in its place or at the end', () => {
    expect(fit(300, 1)).toEqual([0, 1]);
    expect(fit(300, 4)).toEqual([0, 4]);
    expect(fit(10, 3)).toEqual([3]);
  });
});
