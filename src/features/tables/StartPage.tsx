import { Folder } from 'lucide-react';
import { useState } from 'react';
import { useEntities } from '@/data';
import type { TablePracticeOrder } from '@/domain';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';
import { AddExampleContent } from './AddExampleContent';
import { layoutOf } from './layouts';
import type { ShownTableView } from './table-actions';
import { TableViewHead } from './TableViewHead';

/** Where Tech and Life open: the folder that was open last, else the first one. Until package A has built folders, one table view with every concept. */
export function StartPage() {
  const concepts = useEntities((state) => state.concepts);
  const [practiceOrder, setPracticeOrder] = useState<TablePracticeOrder>('random');
  useDocumentTitle('Everything');
  const view: ShownTableView = {
    id: null,
    name: 'Everything',
    conceptIds: [...concepts.keys()],
    practiceOrder,
    setPracticeOrder,
  };
  const layout = layoutOf(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TableViewHead view={view} />
      {layout ? (
        <layout.Content view={view} />
      ) : (
        <EmptyState
          icon={Folder}
          title="Nothing is shown here yet"
          description="Your folders and their table views come here."
          action={<AddExampleContent />}
          className="flex-1"
        />
      )}
    </div>
  );
}
