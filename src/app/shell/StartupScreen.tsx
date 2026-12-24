import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';

export function StartupScreen() {
  return <Loading label="Opening your workspace…" className="h-full" />;
}

export function StartupError({ error }: { error: unknown }) {
  return (
    <EmptyState
      title="HaoStudy could not open its database"
      description={`${error instanceof Error ? error.message : String(error)}. Your data was not changed. Private browsing and blocked site data are common causes.`}
      action={
        <Button variant="primary" onClick={() => window.location.reload()}>
          Try again
        </Button>
      }
      className="h-full"
    />
  );
}
