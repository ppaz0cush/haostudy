import { Lightbulb } from 'lucide-react';
import { useEntities } from '@/data';
import type { Id, LinkMatch } from '@/domain';
import type { Live } from '@/shared/lib/live';
import { LinkFilter } from '@/shared/ui/LinkFilter';
import { ConceptPicker } from './ConceptPicker';

interface KnowledgeFilterProps {
  value: Live<readonly Id[]>;
  match: Live<LinkMatch>;
  onChange: (conceptIds: Id[]) => void;
  onMatchChange: (match: LinkMatch) => void;
}

/** Shows rows that have any or none of the chosen concepts, no concept at all, or some concept. */
export function KnowledgeFilter(props: KnowledgeFilterProps) {
  const concepts = useEntities((state) => state.concepts);
  return (
    <LinkFilter
      {...props}
      icon={Lightbulb}
      label="Knowledge"
      nameOf={(id) => concepts.get(id)?.title ?? 'Deleted concept'}
      picker={<ConceptPicker value={props.value} onChange={props.onChange} canCreate={false} />}
    />
  );
}
