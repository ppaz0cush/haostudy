import type { PopupAnchor } from '@/shared/ui/menu-types';

/** For a popup that asks for something where he writes at the moment. */
export function cursorAnchor(): PopupAnchor {
  const node = document.getSelection()?.focusNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return element ?? { x: window.innerWidth / 2 - 160, y: window.innerHeight * 0.2 };
}
