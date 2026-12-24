import type { Viewport } from '@xyflow/react';
import type { Id } from '@/domain';
import type { Placement } from './place-concepts';

export interface ExplorationState {
  /** Concepts whose connections were added, in this order. */
  expandedIds: readonly Id[];
  hiddenIds: readonly Id[];
  placement: Placement;
}

const EMPTY: ExplorationState = { expandedIds: [], hiddenIds: [], placement: new Map() };

/**
 * What was expanded, hidden and moved around each concept. Going back in the browser shows the
 * same picture again. Nothing is stored: explorations are meant to be temporary.
 */
const states = new Map<Id, ExplorationState>();
const viewports = new Map<Id, Viewport>();

export const explorationMemory = {
  state: (centerId: Id): ExplorationState => states.get(centerId) ?? EMPTY,
  viewport: (centerId: Id): Viewport | undefined => viewports.get(centerId),
  keepState: (centerId: Id, state: ExplorationState): void => void states.set(centerId, state),
  keepViewport: (centerId: Id, viewport: Viewport): void => void viewports.set(centerId, viewport),
};
