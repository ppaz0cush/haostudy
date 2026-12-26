import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Question } from '@/domain';
import { StoredReader } from '@/features/documents';
import { Button } from '@/shared/ui/Button';
import { AnswerEditor } from './AnswerSection';
import { RelatedKnowledge } from './RelatedKnowledge';

/** The answer and what belongs to it, to be compared with what was recalled. It can be corrected in place. */
export function AnswerReader({ question }: { question: Question }) {
  const [editing, setEditing] = useState(question.answerDocumentId === null);
  return (
    <>
      <section aria-label="Answer">
        <div className="mb-1 flex h-6 items-center justify-between">
          <h3 className="font-semibold">Answer</h3>
          {!editing && (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </div>
        {editing || !question.answerDocumentId ? (
          <AnswerEditor question={question} />
        ) : (
          <StoredReader documentId={question.answerDocumentId} />
        )}
      </section>
      <section aria-label="Related knowledge" className="mt-6 border-t border-line pt-3">
        <h3 className="mb-1.5 font-semibold">Related knowledge</h3>
        <RelatedKnowledge question={question} />
      </section>
    </>
  );
}
