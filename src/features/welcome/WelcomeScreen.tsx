import { FileUp, FilePlus2, HardDriveDownload, Telescope, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { findBrowserData, hasWorkspace, type BrowserData } from '@/data';
import { formatDateTime, plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { ProgressDialog } from '@/shared/ui/ProgressDialog';
import { StartPanel } from '@/shared/ui/StartPanel';
import { importBackup, importFromBrowser, loadDemoContent, startEmpty } from './sources';

type State =
  | { step: 'choosing'; error?: string }
  | { step: 'working'; label: string; done: number }
  | { step: 'notes'; notes: string[] };

const describe = ({ counts, changedAt }: BrowserData): string =>
  [
    `${plural(counts.concepts, 'concept')}, ${plural(counts.questions, 'question')} and ${plural(counts.boards, 'board')}`,
    ...(changedAt ? [`last changed on ${formatDateTime(changedAt)}`] : []),
  ].join(', ');

/** Shown when the server has no data yet. `onReady` opens the workspace that was created. */
export function WelcomeScreen({ onReady }: { onReady: () => void }) {
  const [state, setState] = useState<State>({ step: 'choosing' });
  const [found, setFound] = useState<BrowserData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    findBrowserData().then(setFound, (error: unknown) => setProblem(reasonOf(error)));
  }, []);

  const isChoosing = state.step === 'choosing';
  useEffect(() => {
    if (!isChoosing) return;
    const look = () => void hasWorkspace().then((isThere) => isThere && onReady(), console.warn);
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, [isChoosing, onReady]);

  const begin = async (
    label: string,
    load: (onProgress: (done: number) => void) => Promise<string[]>,
  ) => {
    setState({ step: 'working', label, done: 0 });
    try {
      // Another tab may have begun already. To begin again would put aside everything that was written since.
      if (await hasWorkspace()) return onReady();
      const notes = await load((done) => setState({ step: 'working', label, done }));
      if (notes.length > 0) setState({ step: 'notes', notes });
      else onReady();
    } catch (error) {
      setState({ step: 'choosing', error: reasonOf(error) });
    }
  };

  if (state.step === 'notes') return <Notes notes={state.notes} onContinue={onReady} />;

  return (
    <StartPanel
      title="Welcome to HaoStudy"
      description="There is no data on this server yet. How do you want to begin?"
    >
      {state.step === 'working' && <ProgressDialog label={state.label} value={state.done} />}
      {state.step === 'choosing' && state.error && (
        <p role="alert" className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-danger">
          {state.error}. Nothing was changed.
        </p>
      )}
      <div className="flex flex-col gap-2">
        {found && (
          <Choice
            icon={HardDriveDownload}
            title="Take over the data from this browser"
            description={`${describe(found)}. It is copied, so it stays in this browser as well.`}
            isSuggested
            onClick={() => void begin('Copying your knowledge', importFromBrowser)}
          />
        )}
        <Choice
          icon={FileUp}
          title="Restore a backup"
          description="A file that you have downloaded from HaoStudy, of this or any earlier version."
          onClick={() => input.current?.click()}
        />
        <Choice
          icon={FilePlus2}
          title="Start empty"
          description="For your own knowledge, from the beginning."
          onClick={() => void begin('Preparing', startEmpty)}
        />
        <Choice
          icon={Telescope}
          title="Look around with demo content"
          description="Several hundred concepts and questions about software engineering. You can start over at any time."
          onClick={() => void begin('Preparing the demo content', loadDemoContent)}
        />
      </div>
      {problem && (
        <p className="mt-4 text-fg-muted">The data in this browser could not be read: {problem}.</p>
      )}
      <input
        ref={input}
        type="file"
        accept=".zip,.json,application/zip,application/json"
        aria-label="Backup file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Allows choosing the same file again.
          event.target.value = '';
          if (file) void begin('Restoring the backup', (report) => importBackup(file, report));
        }}
      />
    </StartPanel>
  );
}

interface ChoiceProps {
  icon: LucideIcon;
  title: string;
  description: string;
  isSuggested?: boolean;
  onClick: () => void;
}

function Choice({ icon: Icon, title, description, isSuggested = false, onClick }: ChoiceProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left hover:bg-hover ${
        isSuggested ? 'border-accent bg-accent-soft' : 'border-line-strong bg-raised'
      }`}
    >
      <Icon
        size={18}
        aria-hidden
        className={`mt-0.5 shrink-0 ${isSuggested ? 'text-accent' : 'text-fg-faint'}`}
      />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block text-fg-muted">{description}</span>
      </span>
    </button>
  );
}

function Notes({ notes, onContinue }: { notes: readonly string[]; onContinue: () => void }) {
  return (
    <StartPanel
      title="Everything was copied"
      description="A few things did not fit together and were corrected. The original stays as it was."
    >
      <ul className="max-h-80 list-disc overflow-y-auto pl-4 text-fg-muted">
        {notes.map((note) => (
          <li key={note} className="py-0.5">
            {note}
          </li>
        ))}
      </ul>
      <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onContinue}>
        Continue
      </Button>
    </StartPanel>
  );
}
