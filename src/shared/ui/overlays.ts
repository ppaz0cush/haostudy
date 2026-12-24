import type { ReactNode } from 'react';
import { create } from 'zustand';
import { placeOf, type MenuEntry, type PopupAnchor } from './menu-types';

interface MenuRequest {
  place: ReturnType<typeof placeOf>;
  /** Distance from the element it is attached to. */
  gap: number;
  entries: readonly MenuEntry[];
}

interface PopoverRequest {
  place: ReturnType<typeof placeOf>;
  render: (close: () => void) => ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}

interface ConfirmRequest {
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  resolve: (confirmed: boolean) => void;
}

interface OverlayState {
  menu: (MenuRequest & { key: number }) | null;
  popover: (PopoverRequest & { key: number }) | null;
  confirm: ConfirmRequest | null;
}

/**
 * One menu, one popover and one confirmation exist for the whole app and are opened on demand.
 * OverlayHost renders them. This keeps large tables and boards light and opening instant.
 */
export const useOverlays = create<OverlayState>()(() => ({
  menu: null,
  popover: null,
  confirm: null,
}));

let nextKey = 0;

export function openMenu(anchor: PopupAnchor, entries: readonly MenuEntry[]): void {
  const gap = anchor instanceof Element ? 4 : 0;
  useOverlays.setState({
    menu: { place: placeOf(anchor), gap, entries, key: ++nextKey },
    popover: null,
  });
}

/** The content should read live data itself (by id), because it stays open while data changes. */
export function openPopover(
  anchor: PopupAnchor,
  render: PopoverRequest['render'],
  options: Pick<PopoverRequest, 'side'> = {},
): void {
  useOverlays.setState({
    popover: { place: placeOf(anchor), render, ...options, key: ++nextKey },
    menu: null,
  });
}

/** Closes one overlay, but not another one that its last click has opened. */
export const closeOverlay = (key: number): void =>
  useOverlays.setState(({ menu, popover }) => ({
    menu: menu?.key === key ? null : menu,
    popover: popover?.key === key ? null : popover,
  }));

export function confirm(request: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    useOverlays.setState({
      confirm: {
        ...request,
        resolve: (confirmed) => {
          useOverlays.setState({ confirm: null });
          resolve(confirmed);
        },
      },
    });
  });
}
