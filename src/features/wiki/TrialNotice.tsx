import { deleteWikiTrial, reloadPage } from '@/data';
import { reasonOf } from '@/shared/lib/format';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

async function startOver(): Promise<void> {
  const isSure = await confirm({
    title: 'Start the trial over?',
    description:
      'Everything that you have written in the Wiki is deleted for good, and the example comes back. Main and Draft stay as they are.',
    confirmLabel: 'Start over',
    danger: true,
  });
  if (!isSure) return;
  try {
    await deleteWikiTrial();
    await reloadPage();
  } catch (error) {
    toast({ title: 'The trial could not be started over', description: reasonOf(error) });
  }
}

/** Nobody should believe that this is safe. */
export function TrialNotice() {
  return (
    <div className="mx-2 mb-2 rounded-md bg-hover px-2.5 py-1.5 text-xs text-fg-muted">
      Trial: only in this browser.{' '}
      <button
        type="button"
        onClick={() => void startOver()}
        className="underline underline-offset-2 hover:text-fg"
      >
        Start over
      </button>
    </div>
  );
}
