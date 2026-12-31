import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { transact } from '@/data';
import { updateConcepts, type Concept, type Id } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import type { ReadingText } from '@/features/reading';
import { saveAsTemplate } from '@/features/templates';
import { copyLink, routes, type PassageTarget } from '@/navigation';
import { forgetJustCreated, isJustCreated } from './new-concept';

const TOUCH_INTERVAL = 60_000;

/** Its first text exists. */
export const noteDocument = (id: Id, documentId: Id): void =>
  transact({ label: 'Write document', undoable: false }, (tx) =>
    updateConcepts(tx, [id], { documentId }),
  );

/** Editing the document counts as modifying the concept; once a minute is precise enough. */
export function noteEdited({ id, updatedAt }: Concept): void {
  if (Date.now() - Date.parse(updatedAt) < TOUCH_INTERVAL) return;
  transact({ label: 'Edit document', undoable: false }, (tx) => updateConcepts(tx, [id], {}));
}

/** The concept's document. It comes into existence with the first thing the user writes. */
export function ConceptDocument({
  concept,
  passage,
  ...reading
}: {
  concept: Concept;
  /** Where to go in the document. */
  passage: PassageTarget | null;
} & Partial<ReadingText>) {
  const navigate = useNavigate();
  const [autoFocus] = useState(() => isJustCreated(concept.id));
  useEffect(forgetJustCreated, []);

  return (
    <EditableDocument
      key={concept.id}
      ownerId={concept.id}
      documentId={concept.documentId}
      onCreate={(documentId) => noteDocument(concept.id, documentId)}
      onEdited={() => noteEdited(concept)}
      // A template can bring topics along.
      onStart={({ topicIds }) =>
        topicIds.length > 0 &&
        transact({ label: 'Add topics of the template' }, (tx) => {
          const now = tx.get('concepts', concept.id);
          const existing = topicIds.filter((id) => tx.get('topics', id));
          if (!now) return;
          updateConcepts(tx, [concept.id], {
            topicIds: [...new Set([...now.topicIds, ...existing])],
          });
        })
      }
      blockActions={(blocks, anchor) => [
        ...(blocks[0] ? [copyLink(routes.concept(concept.id, blocks[0].id))] : []),
        saveAsTemplate({ blocks }, anchor, (path) => void navigate(path)),
      ]}
      onOpenHistory={() => openHistory({ collection: 'concepts', id: concept.id })}
      placeholder="Write what you know, or press “/” for headings, lists, code and more"
      autoFocus={autoFocus}
      isLast
      offersTemplates
      passage={passage}
      {...reading}
    />
  );
}
