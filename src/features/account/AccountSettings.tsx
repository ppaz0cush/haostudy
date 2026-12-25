import { listAccess } from '@/data';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { Button } from '@/shared/ui/Button';
import { Loading } from '@/shared/ui/feedback';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { BrowserList } from './BrowserList';
import { ChangePassword } from './ChangePassword';
import { KeyList } from './KeyList';

export function AccountSettings() {
  const { value: entries, problem, reload } = useLoaded(null, listAccess);

  return (
    <>
      <SettingGroup
        title="Password"
        description="You need it in every new browser. Nobody can send you a forgotten one, so keep it in your password manager."
      >
        <ChangePassword onChanged={reload} />
      </SettingGroup>
      {problem && (
        <div role="alert" className="mb-8 rounded-md bg-danger-soft px-3 py-2.5">
          <p className="text-danger">Browsers and keys could not be loaded. {problem}</p>
          <Button className="mt-2" onClick={reload}>
            Try again
          </Button>
        </div>
      )}
      {entries ? (
        <>
          <BrowserList
            browsers={entries.filter(({ kind }) => kind === 'browser')}
            onChanged={reload}
          />
          <KeyList keys={entries.filter(({ kind }) => kind === 'key')} onChanged={reload} />
        </>
      ) : (
        !problem && <Loading label="Loading browsers and keys…" />
      )}
    </>
  );
}
