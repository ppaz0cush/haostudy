import { useCallback, useEffect, useState } from 'react';
import { listAccess, type AccessEntry } from '@/data';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Loading } from '@/shared/ui/feedback';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { BrowserList } from './BrowserList';
import { ChangePassword } from './ChangePassword';
import { KeyList } from './KeyList';

export function AccountSettings() {
  const [entries, setEntries] = useState<readonly AccessEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(
    () =>
      listAccess().then(
        (latest) => {
          setEntries(latest);
          setProblem(null);
        },
        (error: unknown) => setProblem(reasonOf(error)),
      ),
    [],
  );
  useEffect(() => void load(), [load]);

  return (
    <>
      <SettingGroup
        title="Password"
        description="You need it in every new browser. Nobody can send you a forgotten one, so keep it in your password manager."
      >
        <ChangePassword onChanged={() => void load()} />
      </SettingGroup>
      {problem && (
        <div role="alert" className="mb-8 rounded-md bg-danger-soft px-3 py-2.5">
          <p className="text-danger">
            Browsers and keys could not be loaded: {problem.replace(/\.$/, '')}.
          </p>
          <Button className="mt-2" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      )}
      {entries ? (
        <>
          <BrowserList
            browsers={entries.filter(({ kind }) => kind === 'browser')}
            onChanged={() => void load()}
          />
          <KeyList
            keys={entries.filter(({ kind }) => kind === 'key')}
            onChanged={() => void load()}
          />
        </>
      ) : (
        !problem && <Loading label="Loading browsers and keys…" />
      )}
    </>
  );
}
