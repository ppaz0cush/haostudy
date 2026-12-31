import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { START_PAGE } from './pages';
import { RescueButton } from './RescueButton';

/** Keeps a failing page from taking the rest of the app down with it. */
export function RouteError({ notFound }: { notFound?: boolean }) {
  const error = useRouteError();
  if (notFound || (isRouteErrorResponse(error) && error.status === 404)) {
    return (
      <EmptyState
        title="There is no page at this address"
        action={
          <Link to={START_PAGE.path} className="text-accent hover:underline">
            {START_PAGE.command}
          </Link>
        }
        className="flex-1"
      />
    );
  }
  return (
    <EmptyState
      title="This page ran into a problem"
      description={`${reasonOf(error)} Your data is safe.`}
      action={
        <div className="flex max-w-90 flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <RescueButton />
        </div>
      }
      className="flex-1"
    />
  );
}
