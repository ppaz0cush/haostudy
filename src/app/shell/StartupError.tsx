import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { RescueButton } from './RescueButton';

/** The workspace could not be opened. Nothing in here may need what is the reason. */
export function StartupError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <EmptyState
      title="Your workspace could not be opened"
      description={`${reasonOf(error)} Your data was not changed.`}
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
