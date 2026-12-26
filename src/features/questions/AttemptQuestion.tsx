import type { Question } from '@/domain';
import { ReferenceLinks } from '@/features/knowledge';

/** The question stays where it is, however long the text gets. */
export function AttemptQuestion({ question }: { question: Question }) {
  return (
    <div className="max-h-[30vh] shrink-0 overflow-y-auto pb-3">
      <h1 className="text-xl leading-snug font-semibold whitespace-pre-line">{question.title}</h1>
      <ReferenceLinks references={question.references} />
    </div>
  );
}
