import type { LucideIcon } from 'lucide-react';
import type { ColorName } from '@/domain';

export interface MenuItem {
  type?: 'item';
  label: string;
  icon?: LucideIcon;
  tone?: ColorName;
  /** Keys as written in SHORTCUTS; display only. */
  shortcut?: string;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/** Menus are plain data, so tables, boards and buttons all share one renderer. */
export type MenuEntry =
  | MenuItem
  | { type: 'submenu'; label: string; icon?: LucideIcon; items: readonly MenuEntry[] }
  | { type: 'label'; label: string }
  | { type: 'separator' };

/** A element to attach a popup to, or a point on the screen. */
export type PopupAnchor = Element | { x: number; y: number };

export const anchorToVirtual = (anchor: PopupAnchor) =>
  anchor instanceof Element
    ? anchor
    : { getBoundingClientRect: () => new DOMRect(anchor.x, anchor.y, 0, 0) };
