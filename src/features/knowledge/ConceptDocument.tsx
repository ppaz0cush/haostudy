import { useEffect, useState } from 'react';
import { transact } from '@/data';
import { updateConcepts, type Concept } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import type { PassageTarget } from '@/navigation';
import { forgetJustCreated, isJustCreated } from './new-concept';

const TOUCH_INTERVAL = 60_000;

/** The concept's document. It comes into existence with the first thing the user writes. */
export function ConceptDocument({
  concept,
  passage,
}: {
  concept: Concept;
  /** Where to go in the document. */
  passage: PassageTarget | null;
}) {
  const [autoFocus] = useState(() => isJustCreated(concept.id));
  useEffect(forgetJustCreated, []);

  return (
    <EditableDocument
      key={concept.id}
      ownerId={concept.id}
      documentId={concept.documentId}
      onCreate={(documentId) =>
        transact({ label: 'Write document', undoable: false }, (tx) =>
          updateConcepts(tx, [concept.id], { documentId }),
        )
      }
      onEdited={() => {
        // Editing the document counts as modifying the concept; once a minute is precise enough.
        if (Date.now() - Date.parse(concept.updatedAt) < TOUCH_INTERVAL) return;
        transact({ label: 'Edit document', undoable: false }, (tx) =>
          updateConcepts(tx, [concept.id], {}),
        );
      }}
      onOpenHistory={() => openHistory({ collection: 'concepts', id: concept.id })}
      placeholder="Write what you know, or press “/” for headings, lists, code and more"
      autoFocus={autoFocus}
      isLast
      offersTemplates
      passage={passage}
    />
  );
}
