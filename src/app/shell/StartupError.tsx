import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { RescueButton } from './RescueButton';

/** The workspace could not be opened. Nothing in here may need what is the reason. */
export function StartupError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const reason = error instanceof Error ? error.message : String(error);
  return (
    <EmptyState
      title="Your workspace could not be opened"
      description={`${reason}. Your data was not changed.`}
      action={
        <div className="flex max-w-90 flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
          <RescueButton />
        </div>
      }
      className="h-full"
    />
  );
}
