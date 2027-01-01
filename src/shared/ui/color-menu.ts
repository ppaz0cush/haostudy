import { COLORS, isTextColor, type ColorName, type TextColorName } from '@/domain';
import { capitalize } from '../lib/format';
import type { MenuItem } from './menu-types';

const entryFor = <T extends TextColorName>(
  color: T,
  current: string | null | undefined,
  onSelect: (color: T) => void,
): MenuItem => ({
  label: capitalize(color),
  tone: color,
  checked: color === current,
  onSelect: () => onSelect(color),
});

/** The palette as menu entries. */
export const colorEntries = (
  current: ColorName | null | undefined,
  onSelect: (color: ColorName) => void,
): MenuItem[] => COLORS.map((color) => entryFor(color, current, onSelect));

/** The same for words, blocks and cells of a page, as the editor names them. One that is not offered any more is there as long as they have it. */
export function textColorEntries(current: string, onSelect: (color: string) => void): MenuItem[] {
  const isFormer = isTextColor(current) && !COLORS.some((color) => color === current);
  return [
    { label: 'Default', checked: current === 'default', onSelect: () => onSelect('default') },
    ...COLORS.map((color) => entryFor(color, current, onSelect)),
    ...(isFormer ? [entryFor(current, current, onSelect)] : []),
  ].map((entry) => ({ ...entry, staysOpen: true }));
}
