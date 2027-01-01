import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { transact, useEntities } from '@/data';
import { createConcept, filterTable, type Id, type TableContext } from '@/domain';
import {
  nameOf,
  NameTaken,
  useConceptCalled,
  type NewConceptGiven,
} from '@/features/concepts';
import { changeConcepts } from '@/features/fields';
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
  /** What was made while he is still in the field, for example because he looks something up in another window. He can go on with the name then. */
  const made = useRef<{ id: Id; title: string } | null>(null);
  const conceptCalled = useConceptCalled();
  /** The one that is called like this already. The name stays in the field then, until he has changed it or gives it up. */
  const findTaken = () =>
    conceptCalled(draft, useEntities.getState().concepts.get(made.current?.id ?? ''));
  const save = () => {
    const title = draft.trim();
    if (!title || title === made.current?.title || findTaken()) return;
    if (made.current) {
      changeConcepts([made.current.id], 'Rename concept', { title });
      made.current.title = title;
      return;
    }
    const name = `“${nameOf({ title })}”`;
    const concept = transact({ label: `Create ${name}` }, (tx) =>
      createConcept(tx, { ...given, title }),
    );
    made.current = { id: concept.id, title };
    const isShown = filterTable([concept], view.filter, context).length > 0;
    toast({
      id: 'concept-created',
      title: `Created ${name}`,
      description: isShown ? undefined : 'The filter of this table view hides it.',
      action: { label: 'Open', onClick: () => openConcept(concept.id) },
    });
  };
  const input = useUncommittedInput(save);
  /** Ready for the next one. */
  const startAnew = () => {
    made.current = null;
    setDraft('');
  };
  const finish = () => {
    input.commit();
    if (!findTaken()) startAnew();
  };
  const taken = findTaken();
  return (
    <form
      className="sticky left-0 flex w-fit items-start border-b border-transparent text-fg-muted focus-within:text-fg"
      onSubmit={(event) => {
        event.preventDefault();
        finish();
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
        onBlur={({ currentTarget: field }) => {
          input.commit();
          if (document.activeElement !== field && !findTaken()) startAnew();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            const { currentTarget: field } = event;
            finish();
            // The new row has pushed it down.
            requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            input.clear();
            if (draft) startAnew();
            else event.currentTarget.blur();
          }
        }}
        className="my-1 field-sizing-content min-h-6 w-100 resize-none rounded-sm bg-transparent px-2 py-0.5 outline-none placeholder:text-fg-faint"
      />
      {taken && <NameTaken concept={taken} className="ml-2 leading-8" />}
    </form>
  );
}
