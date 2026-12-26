import { useState } from 'react';
import { useQuestion } from '@/data';
import type { Id, Question } from '@/domain';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { cn } from '@/shared/lib/cn';
import { Textarea } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { questionActions } from './question-actions';

const SAVE_DELAY = 600;

interface NoteFieldProps {
  question: Question;
  autoFocus?: boolean;
  /** Called on Escape, which otherwise only leaves the field. */
  onClose?: () => void;
  className?: string;
}

/**
 * The note, with line breaks. Unlike a title it is saved while typing, and Escape keeps the text:
 * a note can be long, and there is no version to go back to that is worth losing it.
 */
export function NoteField({ question, autoFocus, onClose, className }: NoteFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const saving = useDebouncedCallback((text: string) => {
    const note = text.trim();
    if (note !== question.note) questionActions.setNote(question.id, note);
  }, SAVE_DELAY);

  return (
    <Textarea
      aria-label="Note"
      rows={2}
      autoFocus={autoFocus}
      value={draft ?? question.note}
      onChange={(event) => {
        setDraft(event.target.value);
        saving.call(event.target.value);
      }}
      onBlur={() => {
        saving.flush();
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.blur();
        onClose?.();
      }}
      placeholder="What did you forget? What is still weak?"
      className={cn(
        'field-sizing-content max-h-[calc(5lh+0.875rem)] resize-none px-2.5',
        className,
      )}
    />
  );
}

/** Belongs next to a revealed answer, because it would give hints before. */
export function QuestionNote({ question }: { question: Question }) {
  return (
    <section aria-label="Note" className="mb-5">
      <h3 className="mb-1 flex h-6 items-center font-semibold">Note</h3>
      {/* The key keeps text that is being typed with its own question. */}
      <NoteField key={question.id} question={question} />
    </section>
  );
}

export function openNoteEditor(anchor: PopupAnchor, questionId: Id): void {
  openPopover(anchor, (close) => <NotePopover questionId={questionId} onClose={close} />);
}

function NotePopover({ questionId, onClose }: { questionId: Id; onClose: () => void }) {
  const question = useQuestion(questionId);
  if (!question) return null;
  return (
    <div className="w-88 p-2">
      <NoteField question={question} autoFocus onClose={onClose} className="min-h-20" />
    </div>
  );
}
