import { useMemo } from 'react';
import { selectAdjacency, useEntities, useUses } from '@/data';
import type { TableContext } from '@/domain';

/** What filters and sorting have to know besides the concepts. The same object until something of it changes. */
export function useTableContext(): TableContext {
  const fields = useEntities((state) => state.fields);
  const choices = useEntities((state) => state.choices);
  const topics = useEntities((state) => state.topics);
  const concepts = useEntities((state) => state.concepts);
  const lines = useEntities(selectAdjacency);
  const uses = useUses();
  return useMemo(
    () => ({
      fields,
      choices,
      topics,
      concepts,
      countOf: uses.countOf,
      hasDrawing: uses.hasDrawing,
      connectedWith: (id) => lines.get(id)?.map(({ otherId }) => otherId) ?? [],
      now: Date.now(),
    }),
    [fields, choices, topics, concepts, lines, uses],
  );
}
