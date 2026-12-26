import { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { Direction, Id } from '@/domain';
import { routes } from '@/navigation';
import { usePreferences } from '@/shared/preferences';

export const MAX_DEPTH = 4;

/**
 * How the surroundings are explored is part of the URL (see `routes.explore`), and the concepts
 * visited on the way are part of the history entry. Back, forward and reload therefore just work.
 */
export function useExplorationUrl(centerId: Id) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const defaultDepth = usePreferences((preferences) => preferences.explorationDepth);

  const depth = Math.min(MAX_DEPTH, Math.max(1, Number(params.get('depth')) || defaultDepth));
  const direction = parseDirection(params.get('direction'));
  const types = params.get('types') ?? '';
  const typeIds = useMemo(() => types.split('.').filter(Boolean), [types]);
  const labels = useMemo(() => params.getAll('label'), [params]);
  const fromBoardId = params.get('from') ?? undefined;
  const trail = parseTrail(location.state);

  const change = (edit: (query: URLSearchParams) => void) =>
    setParams(
      (current) => {
        edit(current);
        return current;
      },
      { replace: true, state: location.state as unknown },
    );

  return {
    depth,
    direction,
    typeIds,
    labels,
    fromBoardId,
    trail,
    setDepth: (next: number) => change((query) => put(query, 'depth', String(next))),
    setDirection: (next: Direction) =>
      change((query) => put(query, 'direction', next === 'any' ? '' : next)),
    setTypeIds: (next: readonly Id[]) => change((query) => put(query, 'types', next.join('.'))),
    setLabels: (next: readonly string[]) =>
      change((query) => {
        query.delete('label');
        for (const label of next) query.append('label', label);
      }),
    showAllKinds: () =>
      change((query) => {
        query.delete('types');
        query.delete('label');
      }),
    /** Makes another concept the center and remembers how it was reached. */
    exploreFrom: (conceptId: Id) => {
      const visitedAt = trail.indexOf(conceptId);
      void navigate(routes.explore(conceptId, { depth, direction, typeIds, labels, fromBoardId }), {
        state: { trail: visitedAt >= 0 ? trail.slice(0, visitedAt) : [...trail, centerId] },
      });
    },
  };
}

function put(query: URLSearchParams, key: string, value: string): void {
  if (value) query.set(key, value);
  else query.delete(key);
}

const parseDirection = (value: string | null): Direction =>
  value === 'outgoing' || value === 'incoming' ? value : 'any';

const parseTrail = (state: unknown): readonly Id[] =>
  state && typeof state === 'object' && 'trail' in state && Array.isArray(state.trail)
    ? (state.trail as Id[])
    : [];
