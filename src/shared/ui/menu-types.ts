import type { LucideIcon } from 'lucide-react';
import type { TextColorName } from '@/domain';

export interface MenuItem {
  type?: 'item';
  label: string;
  icon?: LucideIcon;
  tone?: TextColorName;
  /** Keys as written in SHORTCUTS; display only. */
  shortcut?: string;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Something else can be chosen right after it. */
  staysOpen?: boolean;
  onSelect: () => void;
}

/** Menus are plain data, so tables, drawings and buttons all share one renderer. */
export type MenuEntry =
  | MenuItem
  | { type: 'submenu'; label: string; icon?: LucideIcon; items: readonly MenuEntry[] }
  | { type: 'label'; label: string }
  | { type: 'separator' };

/** A element to attach a popup to, or a point on the screen. */
export type PopupAnchor = Element | { x: number; y: number };

/**
 * Follows an element while it is on the page. A popup stays in place when its element disappears,
 * for example because an edit in the popup has filtered its row out of the table.
 */
export function placeOf(anchor: PopupAnchor) {
  if (!(anchor instanceof Element)) {
    return { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y, 0, 0) };
  }
  let place = anchor.getBoundingClientRect();
  return {
    contextElement: anchor,
    getBoundingClientRect: () => {
      if (anchor.isConnected) place = anchor.getBoundingClientRect();
      return place;
    },
  };
}
