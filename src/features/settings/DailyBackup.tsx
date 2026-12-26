import { useState } from 'react';
import { chooseSecondFolder, tryBackupAgain, useComputer } from '@/data';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';

/** Only on the user's computer: what the program around the app does on its own. */
export function DailyBackup() {
  const backup = useComputer((state) => state.status?.backup);
  if (!backup) return null;
  const { last, problem, second } = backup;
  return (
    <>
      <SettingRow
        label="Every day"
        description={
          <>
            {last
              ? `Last made ${formatDateTime(last.at)}. A new one is made while the app runs, on every day on which something has changed.`
              : 'The first one is made a few minutes after you have written something.'}
            {last && <Folder path={last.folder} />}
            <Problem text={problem} />
          </>
        }
      >
        {problem && <TryAgain />}
      </SettingRow>
      <SettingRow
        label="Second folder"
        description={
          second ? (
            <>
              {second.at
                ? `Has the backup of ${formatDateTime(second.at)}.`
                : 'Gets a copy of every backup from now on.'}
              <Folder path={second.folder} />
              <Problem text={second.problem} />
            </>
          ) : (
            'Gets a copy of every backup. One that OneDrive takes to the internet survives a broken disk. Backups are not encrypted.'
          )
        }
      >
        {second ? (
          <>
            {second.problem && !problem && <TryAgain />}
            <Button onClick={() => void chooseSecondFolder(null).catch(report)}>
              Stop using it
            </Button>
          </>
        ) : (
          <SecondFolderForm />
        )}
      </SettingRow>
    </>
  );
}

/** A path has no spaces to break at. */
const Folder = ({ path }: { path: string }) => (
  <span className="block font-mono text-xs break-all select-all">{path}</span>
);

const Problem = ({ text }: { text: string | null }) =>
  text && <span className="block text-danger">The last attempt has failed: {text}</span>;

const report = (error: unknown) =>
  toast({ title: 'That did not work', description: reasonOf(error) });

function TryAgain() {
  const [isTrying, setIsTrying] = useState(false);
  const tryAgain = async () => {
    if (isTrying) return;
    setIsTrying(true);
    await tryBackupAgain().catch(report);
    setIsTrying(false);
  };
  return (
    <Button aria-busy={isTrying} onClick={() => void tryAgain()}>
      {isTrying ? 'Trying…' : 'Try again'}
    </Button>
  );
}

function SecondFolderForm() {
  const [folder, setFolder] = useState('');
  const [isTrying, setIsTrying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async () => {
    if (isTrying || !folder.trim()) return;
    setIsTrying(true);
    try {
      await chooseSecondFolder(folder);
    } catch (error) {
      setProblem(reasonOf(error));
    }
    setIsTrying(false);
  };
  return (
    <form
      className="w-72"
      onSubmit={(event) => {
        event.preventDefault();
        void choose();
      }}
    >
      <div className="flex gap-2">
        <Input
          aria-label="Second folder"
          aria-invalid={problem !== null}
          placeholder="C:\Users\…\OneDrive\HaoStudy"
          spellCheck={false}
          value={folder}
          onChange={(event) => {
            setFolder(event.target.value);
            setProblem(null);
          }}
        />
        <Button type="submit" aria-busy={isTrying}>
          {isTrying ? 'Trying…' : 'Use'}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}
