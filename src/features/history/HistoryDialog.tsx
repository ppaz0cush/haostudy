import { useState } from 'react';
import { textIdOf, useDocument, useEntities, type TextOwner } from '@/data';
import { referencedDrawingIds, type Concept, type Id, type Question } from '@/domain';
import { Dialog } from '@/shared/ui/Dialog';
import { EmptyState } from '@/shared/ui/feedback';
import { Tabs, type TabItem } from '@/shared/ui/Tabs';
import { DetailHistory } from './DetailHistory';
import { DrawingHistory } from './DrawingHistory';
import { closeHistory } from './history-session';
import { TextHistory } from './TextHistory';
import { TrashLink } from './TrashLink';

type HistoryTab = 'text' | 'drawings' | 'details';

/** Everything that a concept or question has been, with a way back to it. */
export function HistoryDialog({ owner }: { owner: TextOwner }) {
  const { collection, id } = owner;
  const record: Concept | Question | undefined = useEntities((state) => state[collection].get(id));
  const document = useDocument(textIdOf(owner));
  const [tab, setTab] = useState<HistoryTab>('text');
  const [chosen, setChosen] = useState<Id | null>(null);

  // A drawing that was opened from an earlier text may not be in the present one any more.
  const drawings = new Set(
    document.status === 'ready' ? referencedDrawingIds(document.value.blocks) : [],
  );
  if (chosen) drawings.add(chosen);
  const [first] = drawings;
  const drawing = chosen ?? first;

  const tabs: TabItem<HistoryTab>[] = [
    { value: 'text', label: collection === 'concepts' ? 'Text' : 'Answer' },
    ...(drawing ? [{ value: 'drawings', label: 'Drawings' } as const] : []),
    { value: 'details', label: 'Details' },
  ];

  return (
    <Dialog
      open
      onOpenChange={closeHistory}
      title="Version history"
      description={record?.title}
      className="top-[6vh] h-[88vh] max-h-none w-[min(64rem,calc(100vw-2rem))]"
    >
      {record ? (
        <>
          <Tabs
            label="What to look back at"
            value={tab}
            onValueChange={setTab}
            items={tabs}
            className="px-2"
          />
          {tab === 'text' && (
            <TextHistory
              owner={owner}
              onOpenDrawing={(drawingId) => {
                setChosen(drawingId);
                setTab('drawings');
              }}
            />
          )}
          {tab === 'drawings' && drawing && (
            <DrawingHistory ids={[...drawings]} chosen={drawing} onChoose={setChosen} />
          )}
          {tab === 'details' && <DetailHistory owner={owner} record={record} />}
        </>
      ) : (
        <EmptyState
          title={`This ${collection === 'concepts' ? 'concept' : 'question'} no longer exists`}
          description="What was deleted can be restored from the trash, with its text."
          action={<TrashLink />}
        />
      )}
    </Dialog>
  );
}
