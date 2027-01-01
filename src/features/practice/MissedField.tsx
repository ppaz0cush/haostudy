import { useState } from 'react';
import type { Concept } from '@/domain';
import { changeConcepts } from '@/features/fields';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { Textarea } from '@/shared/ui/Input';

const SAVE_DELAY = 600;

/** Saved while he types, and Escape only leaves it: then 1, 2 and 3 rate again. Give it the id of the concept as `key`. */
export function MissedField({ concept: { id, missed } }: { concept: Concept }) {
  const [draft, setDraft] = useState<string | null>(null);
  const saving = useDebouncedCallback((text: string) => {
    const next = text.trim();
    if (next !== missed) {
      changeConcepts([id], 'Write what was missed', { missed: next }, `missed:${id}`);
    }
  }, SAVE_DELAY);
  return (
    <Textarea
      aria-label="Missed"
      placeholder="What did you not remember?"
      rows={1}
      value={draft ?? missed}
      onChange={({ target }) => {
        setDraft(target.value);
        saving.call(target.value);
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
      }}
      className="field-sizing-content max-h-[calc(5lh+0.875rem)] resize-none px-2.5"
    />
  );
}
