import { useEffect, useState } from 'react';
import { transact } from '@/data';
import { nearestTopics, TEMPLATE_TYPE_ID, updateConcepts, type Concept, type Id } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import type { ReadingText } from '@/features/reading';
import { copyLink, routes, type PassageTarget } from '@/navigation';
import { forgetJustCreated, isJustCreated } from './just-created';

const TOUCH_INTERVAL = 60_000;

/** Its first text exists. */
export const noteDocument = (id: Id, documentId: Id): void =>
  transact({ label: 'Write page', undoable: false }, (tx) =>
    updateConcepts(tx, [id], { documentId }),
  );

/** Writing on its page counts as changing the concept; once a minute is precise enough. */
export function noteEdited({ id, updatedAt }: Concept): void {
  if (Date.now() - Date.parse(updatedAt) < TOUCH_INTERVAL) return;
  transact({ label: 'Edit page', undoable: false }, (tx) => updateConcepts(tx, [id], {}));
}

/** The text on the page of a concept. It comes into existence with the first thing that the user writes. */
export function ConceptText({
  concept,
  passage,
  ...reading
}: {
  concept: Concept;
  /** Where to go in the text. */
  passage: PassageTarget | null;
} & Partial<ReadingText>) {
  const [autoFocus] = useState(() => isJustCreated(concept.id));
  useEffect(forgetJustCreated, []);

  return (
    <EditableDocument
      key={concept.id}
      ownerId={concept.id}
      documentId={concept.documentId}
      onCreate={(documentId) => noteDocument(concept.id, documentId)}
      onEdited={() => noteEdited(concept)}
      onStart={({ topicIds }) => addTopics(concept.id, topicIds)}
      blockActions={([first]) => (first ? [copyLink(routes.concept(concept.id, first.id))] : [])}
      onOpenHistory={() => openHistory({ collection: 'concepts', id: concept.id })}
      placeholder="Write, or press “/” for headings, lists, drawings and more"
      autoFocus={autoFocus}
      offersTemplates={concept.typeId !== TEMPLATE_TYPE_ID}
      passage={passage}
      {...reading}
    />
  );
}

/** A template can bring topics along. */
function addTopics(id: Id, topicIds: readonly Id[]): void {
  if (topicIds.length === 0) return;
  transact({ label: 'Add topics of the template' }, (tx) => {
    const now = tx.get('concepts', id);
    if (!now) return;
    const topics = { get: (topicId: Id) => tx.get('topics', topicId) };
    const all = [...new Set([...now.topicIds, ...topicIds.filter(topics.get)])];
    updateConcepts(tx, [id], { topicIds: nearestTopics(topics, all) });
  });
}
