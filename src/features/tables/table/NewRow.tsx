import { Plus } from 'lucide-react';
import { useState } from 'react';
import { createNewConcept, transact } from '@/data';
import { filterTable, onOneLine, type TableContext } from '@/domain';
import type { NewConceptGiven } from '@/features/concepts';
import { openConcept } from '@/navigation';
import { useUncommittedInput } from '@/shared/hooks/use-uncommitted-input';
import { toast } from '@/shared/ui/toast';
import type { OpenTableView } from '../open-view';

interface NewRowProps {
  view: OpenTableView;
  context: TableContext;
  given: NewConceptGiven;
}

/** The last row: a name and Enter make a concept with what the filter asks for, and the field is ready for the next one. Leaving it keeps what is written, except with Escape. */
export function NewRow({ view, context, given }: NewRowProps) {
  const [draft, setDraft] = useState('');
  const create = () => {
    const title = draft.trim();
    if (!title) return;
    setDraft('');
    const concept = transact({ label: `Create “${onOneLine(title)}”` }, (tx) =>
      createNewConcept(tx, { ...given, title }),
    );
    const isShown = filterTable([concept], view.filter, context).length > 0;
    toast({
      id: 'concept-created',
      title: `Created “${onOneLine(title)}”`,
      description: isShown ? undefined : 'The filter of this table view hides it.',
      action: { label: 'Open', onClick: () => openConcept(concept.id) },
    });
  };
  const input = useUncommittedInput(create);
  return (
    <form
      className="sticky left-0 flex w-fit items-start border-b border-transparent text-fg-muted focus-within:text-fg"
      onSubmit={(event) => {
        event.preventDefault();
        input.commit();
      }}
    >
      <span className="flex h-8 w-9 items-center justify-center">
        <Plus size={14} aria-hidden />
      </span>
      <textarea
        aria-label="Name of a new concept"
        placeholder="New concept"
        rows={1}
        value={draft}
        onChange={({ target }) => {
          setDraft(target.value);
          input.note();
        }}
        onBlur={input.commit}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            input.commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            input.clear();
            if (draft) setDraft('');
            else event.currentTarget.blur();
          }
        }}
        className="my-1 field-sizing-content min-h-6 w-100 resize-none rounded-sm bg-transparent px-2 py-0.5 outline-none placeholder:text-fg-faint"
      />
    </form>
  );
}
