import { listAccess } from '@/data';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { useRecheck } from '@/shared/hooks/use-recheck';
import { AccessList } from './AccessList';
import { ConnectAi } from './ConnectAi';

/** Who can use HaoStudy besides the user: AIs that are connected, and programs with a key. */
export function AiSettings() {
  const { value: entries, problem, reload } = useLoaded(null, listAccess);
  useRecheck(reload);
  return (
    <>
      <ConnectAi onNewKey={reload} />
      <AccessList
        entries={entries?.filter(({ kind }) => kind !== 'browser')}
        problem={problem}
        onChanged={reload}
      />
    </>
  );
}
