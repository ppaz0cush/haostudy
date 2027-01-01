import { APP_SCOPE, useEntities } from '@/data';
import type { Id } from '@/domain';
import { routes } from '@/navigation';
import type { MapSupport } from '../engine';
import { openConceptPicker } from './concept-picker';
import { drawLine, lineKindMenu, lineMenu, removeLine } from './lines';

/** What a mindmap in Tech and Life needs of the knowledge. What becomes a concept is made by the map itself, in one step with the branch. */
export const createNodeSupport = (pageOf: Id | null): MapSupport => ({
  scopes: [APP_SCOPE],
  pageOf,
  pickLink: (anchor, words, { onChosen, onNamed }) =>
    openConceptPicker(anchor, {
      words,
      onChosen: (id) => onChosen(routes.concept(id)),
      onNew: (title) => onNamed?.(title),
    }),
  createConcept: () => {
    throw new Error('A branch becomes a concept in one step with the map');
  },
  // One that is there already is enough: the branch between them says more.
  connect: (sourceId, targetId) =>
    [...useEntities.getState().relationships.values()].find(
      (line) =>
        (line.sourceId === sourceId && line.targetId === targetId) ||
        (line.sourceId === targetId && line.targetId === sourceId),
    )?.id ?? drawLine(sourceId, targetId),
  connectionKinds: (id) => lineKindMenu(id, { x: 0, y: 0 }),
  connectionMenu: (id, anchor) => lineMenu(id, anchor),
  removeConnection: removeLine,
});
