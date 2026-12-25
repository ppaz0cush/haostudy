import { NewerDataError, UpgradeError } from '@/data';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { RescueButton } from './RescueButton';

export function StartupScreen({ isBlocked = false }: { isBlocked?: boolean }) {
  return isBlocked ? (
    <EmptyState
      title="Close all other HaoStudy tabs"
      description="One of them still uses the data in its earlier form, which this version has to change. This tab goes on by itself afterwards."
      className="h-full"
    />
  ) : (
    <Loading label="Opening your workspace…" className="h-full" />
  );
}

/** What happened, and what it means for the data. */
function explain(error: unknown): { title: string; description: string } {
  const reason = error instanceof Error ? error.message : String(error);
  if (error instanceof NewerDataError) {
    return {
      title: 'This data needs a newer version of HaoStudy',
      description:
        'It was last used with a newer version. This one would damage it, so nothing was changed. Start the newer version again.',
    };
  }
  if (error instanceof UpgradeError) {
    return {
      title: 'Your data could not be updated for this version',
      description: `Nothing was changed, and the version you used before still opens it. The reason: ${reason}.`,
    };
  }
  return {
    title: 'HaoStudy could not open its database',
    description: `${reason}. Your data was not changed. Private browsing and blocked site data are common causes.`,
  };
}

export function StartupError({ error }: { error: unknown }) {
  return (
    <EmptyState
      {...explain(error)}
      action={
        <div className="flex max-w-90 flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Try again
          </Button>
          <RescueButton />
        </div>
      }
      className="h-full"
    />
  );
}
