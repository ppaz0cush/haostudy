import { useState } from 'react';
import { textIdOf, useDocument, useEntities, type TextOwner } from '@/data';
import { referencedDrawingIds, type Id } from '@/domain';
import { Dialog } from '@/shared/ui/Dialog';
import { EmptyState } from '@/shared/ui/feedback';
import { Tabs, type TabItem } from '@/shared/ui/Tabs';
import { DetailHistory, type DetailHistoryProps } from './DetailHistory';
import { DrawingHistory } from './DrawingHistory';
import { closeHistory } from './history-session';
import { TextHistory } from './TextHistory';
import { TrashLink } from './TrashLink';

type HistoryTab = 'text' | 'drawings' | 'details';

const NOUNS = {
  attempts: 'attempt',
  concepts: 'concept',
  questions: 'question',
  templates: 'template',
  practiceResults: 'result',
};

/** Everything that a concept, question, attempt or template has been, with a way back to it. */
export function HistoryDialog({ owner }: { owner: TextOwner }) {
  const title = useTitle(owner);
  const details = useDetails(owner);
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
    { value: 'text', label: owner.collection === 'questions' ? 'Answer' : 'Text' },
    ...(drawing ? [{ value: 'drawings', label: 'Drawings' } as const] : []),
    // Attempts and templates have nothing but their text, and a name.
    ...(details ? [{ value: 'details', label: 'Details' } as const] : []),
  ];

  return (
    <Dialog
      open
      onOpenChange={closeHistory}
      title="Version history"
      description={title}
      className="top-[6vh] h-[88vh] max-h-none w-[min(64rem,calc(100vw-2rem))]"
    >
      {title !== undefined ? (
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
          {tab === 'details' && details && <DetailHistory {...details} />}
        </>
      ) : (
        <EmptyState
          title={`This ${NOUNS[owner.collection]} no longer exists`}
          description="What was deleted can be restored from the trash, with its text."
          action={<TrashLink />}
        />
      )}
    </Dialog>
  );
}

/** Undefined when it does not exist any more. An attempt is called like its question, and a result like its concept. */
function useTitle({ collection, id }: TextOwner): string | undefined {
  return useEntities((state) => {
    if (collection === 'templates') return state.templates.get(id)?.name;
    if (collection === 'practiceResults') {
      return state.concepts.get(state.practiceResults.get(id)?.conceptId ?? '')?.title;
    }
    if (collection !== 'attempts') return state[collection].get(id)?.title;
    return state.questions.get(state.attempts.get(id)?.questionId ?? '')?.title;
  });
}

function useDetails({ collection, id }: TextOwner): DetailHistoryProps | null {
  const record = useEntities((state) =>
    collection === 'concepts' || collection === 'questions' ? state[collection].get(id) : undefined,
  );
  if (!record || (collection !== 'concepts' && collection !== 'questions')) return null;
  return { owner: { collection, id }, record };
}
