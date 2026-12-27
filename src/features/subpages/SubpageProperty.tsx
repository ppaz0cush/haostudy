import { Files } from 'lucide-react';
import type { Concept, Question, SubpageScope } from '@/domain';
import { Property, ValueButton } from '@/shared/ui/Property';
import { subpageActions } from './subpage-actions';
import { SubpageTags } from './SubpageTags';

interface SubpagePropertyProps {
  scope: SubpageScope;
  record: Pick<Concept | Question, 'id' | 'subpageIds'>;
}

/** On which pages something is, in its panel. */
export function SubpageProperty({ scope, record: { id, subpageIds } }: SubpagePropertyProps) {
  return (
    <Property icon={Files} label="Pages">
      <ValueButton label="Pages" onOpen={(anchor) => subpageActions.choose(scope, anchor, [id])}>
        {subpageIds.length > 0 ? (
          <SubpageTags ids={subpageIds} />
        ) : (
          <span className="text-fg-faint">Add to a page</span>
        )}
      </ValueButton>
    </Property>
  );
}
