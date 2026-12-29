import { onOneLine } from '@/domain';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { cleanUp, closeCleanUp, useCleanUp } from './tidy-draft';

/** Lists what "Clean up" would take away, because the rule alone does not tell. Nothing happens before the user agrees. */
export function CleanUpDialog() {
  const plan = useCleanUp((state) => state.plan);
  if (!plan) return null;
  const { boards, concepts, kept } = plan;
  const keepsNothing = kept.boards + kept.concepts === 0;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && closeCleanUp()}
      title="Clean up Draft"
      description="What is neither High nor on a High board goes to the trash. You can bring it back from there."
      className="w-[min(34rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button autoFocus={keepsNothing} onClick={closeCleanUp}>
            Cancel
          </Button>
          <Button variant="danger" autoFocus={!keepsNothing} onClick={() => void cleanUp(plan)}>
            Move to trash
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-2">
        {/* Above the lists, which can be longer than the window. */}
        {keepsNothing ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
            That is everything in Draft, because nothing here has the priority High.
          </p>
        ) : (
          <p className="text-fg-muted">
            {plural(kept.boards, 'board')} and {plural(kept.concepts, 'concept')} stay.
          </p>
        )}
        <Going label="Boards" names={boards.map(({ name }) => name)} />
        <Going label="Concepts" names={concepts.map(({ title }) => title)} />
      </div>
    </Dialog>
  );
}

function Going({ label, names }: { label: string; names: readonly string[] }) {
  if (names.length === 0) return null;
  const sorted = names.map(onOneLine).toSorted((a, b) => a.localeCompare(b));
  return (
    <section>
      <h3 className="mb-1 text-xs font-medium text-fg-faint">
        {label} · {names.length}
      </h3>
      <ul
        aria-label={label}
        className="max-h-44 overflow-y-auto rounded-md border border-line px-3 py-1"
      >
        {sorted.map((name, index) => (
          <li key={index} className="truncate py-0.5">
            {name || '(no title)'}
          </li>
        ))}
      </ul>
    </section>
  );
}
