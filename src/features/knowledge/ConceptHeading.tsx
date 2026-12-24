import { ArchiveRestore } from 'lucide-react';
import type { Concept } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { conceptActions } from './concept-actions';

/** Title and one-line description, both edited in place. */
export function ConceptHeading({ concept, large }: { concept: Concept; large?: boolean }) {
  return (
    <div>
      {concept.archivedAt && (
        <div className="mb-2 flex items-center gap-2 rounded-md bg-hover px-2.5 py-1 text-fg-muted">
          <span className="flex-1">This concept is archived.</span>
          <Button
            size="sm"
            icon={ArchiveRestore}
            onClick={() => conceptActions.setArchived([concept.id], false)}
          >
            Restore
          </Button>
        </div>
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
