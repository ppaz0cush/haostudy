import { ListPlus, Pencil } from 'lucide-react';
import { useRef } from 'react';
import {
  selectAdjacency,
  selectConceptsByTopic,
  selectQuestionsByConcept,
  transact,
  useEntities,
} from '@/data';
import { updateTopic, type Concept, type Id, type Topic } from '@/domain';
import { StoredReader } from '@/features/documents';
import {
  conceptActions,
  openConceptPicker,
  showConceptTab,
  StatusBadge,
} from '@/features/knowledge';
import { PeekLink, setPeekList, usePeek } from '@/navigation';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { live } from '@/shared/lib/live';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { ValueButton } from '@/shared/ui/Property';
import { FundamentalsOutline } from './FundamentalsOutline';

const NONE: readonly Id[] = [];

const setFundamentals = (topicId: Id, fundamentalConceptIds: readonly Id[], label: string) =>
  transact({ label }, (tx) => updateTopic(tx, topicId, { fundamentalConceptIds }));

/** The basics of a topic as one continuous text, in an order chosen by the user. */
export function TopicFundamentals({ topic }: { topic: Topic }) {
  const concepts = useEntities((state) => state.concepts);
  const inTopic = useEntities(selectConceptsByTopic).get(topic.id) ?? [];
  const scroller = useRef<HTMLDivElement>(null);
  const items = topic.fundamentalConceptIds.flatMap((id) => concepts.get(id) ?? []);

  const choose = (anchor: HTMLElement) =>
    openConceptPicker(
      anchor,
      live(useEntities, (state) => state.topics.get(topic.id)?.fundamentalConceptIds ?? NONE),
      (ids) => setFundamentals(topic.id, ids, 'Choose fundamentals'),
      { topicIds: [topic.id] },
    );

  if (items.length === 0) {
    const important = inTopic.filter(({ priority }) => priority === 'high').slice(0, 12);
    return (
      <EmptyState
        icon={ListPlus}
        title={`Choose the fundamentals of ${topic.name}`}
        description={
          HAS_QUESTIONS
            ? 'Pick the concepts to read before an interview. They are shown here as one text.'
            : 'Pick the concepts to begin with. They are shown here as one text.'
        }
        action={
          <span className="flex gap-2">
            {important.length > 0 && (
              <Button
                variant="primary"
                onClick={() =>
                  setFundamentals(
                    topic.id,
                    important.map(({ id }) => id),
                    'Choose fundamentals',
                  )
                }
              >
                Start with {plural(important.length, 'important concept')}
              </Button>
            )}
            <Button onClick={(event) => choose(event.currentTarget)}>Choose concepts</Button>
          </span>
        }
        className="flex-1"
      />
    );
  }
  return (
    <div ref={scroller} className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-280 items-start gap-10 px-6 pt-5 pb-[40vh]">
        <FundamentalsOutline
          items={items}
          scroller={scroller}
          onChoose={choose}
          onChange={(ids, label) => setFundamentals(topic.id, ids, label)}
        />
        <article className="mx-auto w-full max-w-(--doc-width) min-w-0">
          {items.map((concept) => (
            <FundamentalSection
              key={concept.id}
              concept={concept}
              ids={topic.fundamentalConceptIds}
            />
          ))}
        </article>
      </div>
    </div>
  );
}

function FundamentalSection({ concept, ids }: { concept: Concept; ids: readonly Id[] }) {
  const { open } = usePeek();
  const questions = useEntities(selectQuestionsByConcept).get(concept.id)?.length ?? 0;
  const connections = useEntities(selectAdjacency).get(concept.id)?.length ?? 0;
  const show = (tab: Parameters<typeof showConceptTab>[0]) => {
    showConceptTab(tab);
    setPeekList('concept', ids);
    open({ type: 'concept', id: concept.id });
  };
  return (
    <section
      data-concept={concept.id}
      aria-label={concept.title}
      className="scroll-mt-4 border-b border-line pb-6 not-first:pt-6 last:border-0"
    >
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 text-2xl font-semibold whitespace-pre-line">
          <PeekLink
            item={{ type: 'concept', id: concept.id }}
            onClick={() => setPeekList('concept', ids)}
          >
            {concept.title}
          </PeekLink>
        </h2>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <ValueButton
            label="Status"
            onOpen={(anchor) => conceptActions.chooseStatus(anchor, [concept.id], concept.status)}
          >
            <StatusBadge status={concept.status} />
          </ValueButton>
          <IconButton icon={Pencil} size="sm" label="Edit" onClick={() => show('document')} />
        </span>
      </div>
      {concept.description && (
        <p className="mt-0.5 whitespace-pre-line text-fg-muted">{concept.description}</p>
      )}
      {concept.documentId && (
        <StoredReader documentId={concept.documentId} className="doc-nested mt-2" />
      )}
      <div className="mt-2 -ml-2 flex gap-1">
        {!concept.documentId && (
          <Button size="sm" variant="ghost" onClick={() => show('document')}>
            Write about it
          </Button>
        )}
        {questions > 0 && (
          <Button size="sm" variant="ghost" onClick={() => show('questions')}>
            {plural(questions, 'question')}
          </Button>
        )}
        {connections > 0 && (
          <Button size="sm" variant="ghost" onClick={() => show('connections')}>
            {plural(connections, 'connection')}
          </Button>
        )}
      </div>
    </section>
  );
}
