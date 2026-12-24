import type { Concept } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { ArchivedBanner } from '@/shared/ui/ArchivedBanner';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { conceptActions } from './concept-actions';

/** Title and one-line description, both edited in place. */
export function ConceptHeading({ concept, large }: { concept: Concept; large?: boolean }) {
  return (
    <div>
      {concept.archivedAt && (
        <ArchivedBanner
          noun="concept"
          onRestore={() => conceptActions.setArchived([concept.id], false)}
        />
      )}
      <InlineEdit
        label="Title"
        value={concept.title}
        multiline
        required
        onCommit={(title) => conceptActions.update([concept.id], { title }, 'Rename concept')}
        className={cn('font-semibold', large ? 'text-2xl' : 'text-xl')}
      />
      <InlineEdit
        label="Description"
        value={concept.description}
        multiline
        placeholder="Describe it in one sentence"
        onCommit={(description) =>
          conceptActions.update([concept.id], { description }, 'Edit description')
        }
        className="mt-1 text-fg-muted"
      />
    </div>
  );
}
