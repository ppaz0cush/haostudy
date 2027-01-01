import { getCommonBounds } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState } from '@excalidraw/excalidraw/types';
import type { BarPlace } from '../LinkBar';

export interface DrawnSelection {
  ids: readonly string[];
  /** Where it is, in pixels from the upper left corner of the canvas. */
  box: BarPlace;
}

/** They belong to a shape or an arrow. */
const isInside = (element: ExcalidrawElement): boolean =>
  element.type === 'text' && element.containerId !== null;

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

interface Selected {
  ids: readonly string[];
  bounds: ReturnType<typeof getCommonBounds>;
}

function findSelected(
  elements: readonly ExcalidrawElement[],
  ids: AppState['selectedElementIds'],
): Selected | null {
  const selected = elements.filter(
    (element) => ids[element.id] && !element.isDeleted && !isInside(element),
  );
  return selected.length > 0
    ? { ids: selected.map(({ id }) => id), bounds: getCommonBounds(selected) }
    : null;
}

/**
 * Says what is selected and where that is on the screen. It is asked in every frame while the canvas moves, so it only looks for the
 * elements again when one of them (`version`) or the selection has changed.
 */
export function createDescriber(): (
  elements: readonly ExcalidrawElement[],
  state: AppState,
  version: string,
) => DrawnSelection | null {
  let known: { ids: object; version: string; selected: Selected | null } | null = null;
  return (elements, state, version) => {
    if (isBusy(state)) return null;
    const chosen = state.selectedElementIds;
    if (known?.ids !== chosen || known.version !== version) {
      known = { ids: chosen, version, selected: findSelected(elements, chosen) };
    }
    if (!known.selected) return null;
    const { ids, bounds } = known.selected;
    const [x1, y1, x2, y2] = bounds;
    const { scrollX, scrollY, zoom } = state;
    return {
      ids,
      box: {
        left: (x1 + scrollX) * zoom.value,
        top: (y1 + scrollY) * zoom.value,
        right: (x2 + scrollX) * zoom.value,
        bottom: (y2 + scrollY) * zoom.value,
      },
    };
  };
}
