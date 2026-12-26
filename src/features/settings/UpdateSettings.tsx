import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  goBackToVersionBefore,
  isPageOutdated,
  reloadPage,
  updateApp,
  useComputer,
  type ComputerStatus,
} from '@/data';
import { BUILD } from '@/shared/config/build-info';
import { formatDateTime, plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';

type Version = NonNullable<ComputerStatus['version']>;

/** Only on the user's computer: what the program around the app can start instead of this version. */
export function UpdateSettings() {
  const version = useComputer((state) => state.status?.version);
  const isOutdated = useComputer(isPageOutdated);
  const [hasAsked, setHasAsked] = useState(false);
  useEffect(() => {
    // On another page, the user may be in the middle of a sentence. There, the sidebar offers it.
    if (isOutdated && hasAsked) void reloadPage();
  }, [isOutdated, hasAsked]);
  if (!version) return null;

  const change = (begin: () => Promise<void>) => {
    if (version.isChanging) return;
    setHasAsked(true);
    begin().catch((error: unknown) =>
      toast({ title: 'That did not work', description: reasonOf(error) }),
    );
  };
  return (
    <SettingGroup
      title="Updates"
      description="What is finished in the project of HaoStudy is offered here. Nothing changes until you want it."
    >
      {version.problem && !version.isChanging && <Trouble {...version.problem} />}
      {isOutdated ? (
        <SettingRow
          label="The other version is running"
          description="This page is still from the one before. What you have written stays."
        >
          <Button variant="primary" onClick={() => void reloadPage()}>
            Reload
          </Button>
        </SettingRow>
      ) : (
        <Newest version={version} onUpdate={() => change(updateApp)} />
      )}
      {version.before && !version.isChanging && !isOutdated && (
        <SettingRow
          label="The version before"
          description={
            version.before.isCompatible
              ? `If something does not work any more, go back to the version of ${formatDateTime(version.before.committedAt)}. What you have written stays.`
              : 'This update has changed how your notes are stored, so a click cannot take it back. An agent can, without losing anything: “Going back when an update was bad” in docs/maintenance.md.'
          }
        >
          {version.before.isCompatible && (
            <Button onClick={() => change(goBackToVersionBefore)}>Go back</Button>
          )}
        </SettingRow>
      )}
    </SettingGroup>
  );
}

function Newest({ version, onUpdate }: { version: Version; onUpdate: () => void }) {
  const { newest, isChanging } = version;
  if (isChanging) {
    return (
      <SettingRow
        label="Changing the version…"
        description="This takes about a minute. You can go on working. Towards the end, nothing is saved for some seconds, and then everything at once."
      >
        <Button aria-busy>Changing…</Button>
      </SettingRow>
    );
  }
  if (!newest) {
    return (
      <SettingRow
        label="This version"
        description={`There is nothing newer. It was built ${formatDateTime(BUILD.builtAt)}.`}
      />
    );
  }
  // The same words twice, for example after a merge, say nothing more.
  const textsOf = (wanted: 'feat' | 'fix') => [
    ...new Set(newest.news.filter(({ kind }) => kind === wanted).map(({ text }) => text)),
  ];
  return (
    <>
      <SettingRow
        label="New version"
        description={
          newest.isDeclined
            ? 'You have gone back from it. The sidebar says so when there is something newer.'
            : 'It is tried with a copy of your notes first. Until it works, this one goes on.'
        }
      >
        <Button variant="primary" onClick={onUpdate}>
          Update
        </Button>
      </SettingRow>
      {newest.news.length === 0 && (
        <p className="py-2.5 text-fg-muted">Nothing in it that you would see.</p>
      )}
      <News title="New" texts={textsOf('feat')} />
      <News title="Fixed" texts={textsOf('fix')} />
    </>
  );
}

function Trouble({ title, description, reason }: NonNullable<Version['problem']>) {
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast({ title: 'Copied the reason' });
  };
  return (
    <SettingRow
      label={title}
      description={
        <span role="alert" className="text-danger">
          {description}
        </span>
      }
    >
      {reason && (
        <Button icon={Copy} onClick={() => void copy(`${title}.\n${reason}`)}>
          Copy the reason
        </Button>
      )}
    </SettingRow>
  );
}

const SHOWN = 8;

function News({ title, texts }: { title: string; texts: string[] }) {
  const [isComplete, setIsComplete] = useState(false);
  if (texts.length === 0) return null;
  const shown = isComplete ? texts : texts.slice(0, SHOWN);
  return (
    <section aria-label={title} className="border-b border-line py-2.5 last:border-0">
      <h3 className="font-medium">{title}</h3>
      <ul className="mt-0.5 list-disc pl-4 text-fg-muted">
        {shown.map((text) => (
          <li key={text}>{text.charAt(0).toUpperCase() + text.slice(1)}</li>
        ))}
      </ul>
      {shown.length < texts.length && (
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => setIsComplete(true)}>
          Show {plural(texts.length - SHOWN, 'more', 'more')}
        </Button>
      )}
    </section>
  );
}
