import { getCommonBounds, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState } from '@excalidraw/excalidraw/types';
import type { DrawnSelection } from '../engine';

const isFrame = ({ type }: ExcalidrawElement): boolean => type === 'frame' || type === 'magicframe';
/** They belong to a shape or an arrow, which has the link. */
const isInside = (element: ExcalidrawElement): boolean =>
  element.type === 'text' && element.containerId !== null;

/** These cover what lies below them. A line only has a box around it that is mostly empty. */
const COVERING: ReadonlySet<string> = new Set(['rectangle', 'diamond', 'ellipse', 'image', 'text']);
/** The icon of a link stands at the upper right corner, outside of the element. */
const ICON = 20;

/**
 * The element that somebody means who clicks there while only looking, whether it has a link or not. Excalidraw has a rule of its
 * own, which is of no use here: on a canvas that is narrow because of the panel beside it, only the small icon can be
 * clicked, and a frame with a link hides those of everything in it.
 */
export function elementAt(
  pointer: { clientX: number; clientY: number },
  elements: readonly ExcalidrawElement[],
  state: AppState,
): ExcalidrawElement | undefined {
  const { x, y } = viewportCoordsToSceneCoords(pointer, state);
  const icon = ICON / state.zoom.value;
  const isMeant = (element: ExcalidrawElement) => {
    if (element.isDeleted || isInside(element)) return false;
    if (!element.link && !COVERING.has(element.type)) return false;
    const [left, top, right, bottom] = getCommonBounds([element]);
    const isOn = x >= left && x <= right && y >= top && y <= bottom;
    const isOnIcon = x >= right && x <= right + icon && y >= top - icon && y <= top;
    return isOn || (element.link !== null && isOnIcon);
  };
  return (
    elements.findLast((element) => !isFrame(element) && isMeant(element)) ??
    elements.findLast((element) => isFrame(element) && isMeant(element))
  );
}

function wordsOf(element: ExcalidrawElement, elements: readonly ExcalidrawElement[]): string {
  if ('name' in element) return element.name ?? '';
  const text =
    element.type === 'text'
      ? element
      : elements.find(
          (other) => other.type === 'text' && other.containerId === element.id && !other.isDeleted,
        );
  return text?.type === 'text' ? text.originalText.trim() : '';
}

/** Something is happening to what is selected, so nothing should appear beside it. */
const isBusy = (state: AppState): boolean =>
  Boolean(
    state.newElement ||
    state.multiElement ||
    state.editingTextElement ||
    state.editingLinearElement ||
    state.croppingElementId ||
    state.resizingElement ||
    state.selectionElement ||
    state.selectedElementsAreBeingDragged ||
    state.isRotating ||
    state.contextMenu ||
    state.openDialog,
  );

export function describeSelection(
  elements: readonly ExcalidrawElement[],
  state: AppState,
): DrawnSelection | null {
  if (state.viewModeEnabled || isBusy(state)) return null;
  const selected = elements.filter(
    (element) => state.selectedElementIds[element.id] && !element.isDeleted && !isInside(element),
  );
  const [first] = selected;
  if (!first) return null;
  const words = selected.map((element) => wordsOf(element, elements)).filter(Boolean);
  const [x1, y1, x2, y2] = getCommonBounds(selected);
  const { scrollX, scrollY, zoom } = state;
  return {
    ids: selected.map(({ id }) => id),
    words: words.length === 1 ? words[0]! : '',
    link: selected.every(({ link }) => link === first.link) ? first.link : null,
    box: {
      left: (x1 + scrollX) * zoom.value,
      top: (y1 + scrollY) * zoom.value,
      right: (x2 + scrollX) * zoom.value,
      bottom: (y2 + scrollY) * zoom.value,
    },
  };
}

const TOOLTIP = 'excalidraw-tooltip';

/**
 * Excalidraw shows the address of a link when the pointer is above it, which tells the user nothing about a concept. There is
 * no setting for that, so the name takes its place before the browser draws it. Returns how to stop.
 */
export function nameLinks(nameOf: (link: string) => string | null): () => void {
  let tooltip = document.querySelector(`.${TOOLTIP}`);
  if (!tooltip) {
    // Excalidraw uses the first element with this name, and makes one only when there is none.
    tooltip = document.createElement('div');
    tooltip.classList.add(TOOLTIP);
    document.body.append(tooltip);
  }
  const shown = tooltip;
  const observer = new MutationObserver(() => {
    const link = shown.textContent;
    const name = link.startsWith('/') ? nameOf(link) : null;
    if (name !== null && name !== link) shown.textContent = name;
  });
  observer.observe(shown, { childList: true });
  return () => observer.disconnect();
}
