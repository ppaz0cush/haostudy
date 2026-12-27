import { listAccess } from '@/data';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { Button } from '@/shared/ui/Button';
import { Loading } from '@/shared/ui/feedback';
import { KeyList } from './KeyList';

/** Who can use HaoStudy besides the user: AIs that are connected, and programs with a key. */
export function AiSettings() {
  const { value: entries, problem, reload } = useLoaded(null, listAccess);
  if (problem) {
    return (
      <div role="alert" className="mb-8 rounded-md bg-danger-soft px-3 py-2.5">
        <p className="text-danger">The list could not be loaded. {problem}</p>
        <Button className="mt-2" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  }
  if (!entries) return <Loading label="Loading who has access…" />;
  return <KeyList keys={entries.filter(({ kind }) => kind !== 'browser')} onChanged={reload} />;
}
