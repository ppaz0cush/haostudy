import { COLORS, type ColorName } from '@/domain';
import { capitalize } from '../lib/format';
import type { MenuItem } from './menu-types';

/** The palette as menu entries. */
export const colorEntries = (
  current: ColorName | null | undefined,
  onSelect: (color: ColorName) => void,
): MenuItem[] =>
  COLORS.map((color) => ({
    label: capitalize(color),
    tone: color,
    checked: color === current,
    onSelect: () => onSelect(color),
  }));
