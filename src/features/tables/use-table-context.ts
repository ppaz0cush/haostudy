import { useMemo, useSyncExternalStore } from 'react';
import { selectAdjacency, useEntities, useUses } from '@/data';
import type { TableContext } from '@/domain';

/** “The last 7 days” have to go on while a page stays open. Every time zone begins its days with a quarter of an hour, and more often nothing has to be filtered again. */
const QUARTER = 15 * 60_000;
const presentQuarter = (): number => Math.floor(Date.now() / QUARTER) * QUARTER;
function everyMinute(listener: () => void): () => void {
  const timer = setInterval(listener, 60_000);
  return () => clearInterval(timer);
}

/** What filters and sorting have to know besides the concepts. The same object until something of it changes. */
export function useTableContext(): TableContext {
  const fields = useEntities((state) => state.fields);
  const choices = useEntities((state) => state.choices);
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  const lines = useEntities(selectAdjacency);
  const uses = useUses();
  const now = useSyncExternalStore(everyMinute, presentQuarter);
  return useMemo(
    () => ({
      fields,
      choices,
      topics,
      concepts,
      countOf: uses.countOf,
      hasDrawing: uses.hasDrawing,
      connectedWith: (id) => lines.get(id)?.map(({ otherId }) => otherId) ?? [],
      now,
    }),
    [fields, choices, topics, concepts, lines, uses, now],
  );
}
