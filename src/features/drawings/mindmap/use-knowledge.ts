import { useEntities } from '@/data';
import type { Knowledge } from './knowledge';

/** As the app has it now. */
export function useKnowledge(): Knowledge {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const relationships = useEntities((state) => state.relationships);
  const relationshipTypes = useEntities((state) => state.relationshipTypes);
  return { concepts, topics, relationships, relationshipTypes };
}
