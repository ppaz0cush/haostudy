import { Download, HardDriveDownload } from 'lucide-react';
import { useState } from 'react';
import {
  closeLegacyTabs,
  exportBrowserData,
  exportKeptBrowserData,
  findBrowserData,
  findEarlierImport,
  prepareBrowserData,
  type BrowserData,
  type LegacyKept,
} from '@/data';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';
import { describeSize, downloadBrowserData } from './backup-actions';
import { ImportDialog, type ImportPlan } from './ImportDialog';

/** For the data from the time before the server. Only visible in a browser that has some. */
export function BrowserDataSettings() {
  const { value: data, problem } = useLoaded(null, () => findBrowserData());
  if (!data && !problem) return null;
  return (
    <SettingGroup
      title="Data of earlier versions in this browser"
      description="Until December 2026, HaoStudy kept everything in the browser. That data is still here, and the app never changes or deletes it."
    >
      {problem && (
        <SettingRow label="Data in this browser" description={`It could not be read. ${problem}`} />
      )}
      {data && hasContent(data) && <CurrentRow data={data} />}
      {data?.kept.map((entry) => (
        <KeptRow key={entry.id} entry={entry} />
      ))}
    </SettingGroup>
  );
}

const hasContent = ({ counts }: BrowserData): boolean =>
  Object.values(counts).some((count) => count > 0);

function CurrentRow({ data: { counts, changedAt, source } }: { data: BrowserData }) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const earlier = findEarlierImport(source);
  const check = async () => {
    if (isChecking) return;
    setIsChecking(true);
    try {
      // They may still have something to write down that belongs to this data.
      await closeLegacyTabs();
      setPlan(await prepareBrowserData());
    } catch (error) {
      toast({ title: 'The data could not be read', description: reasonOf(error) });
    }
    setIsChecking(false);
  };

  return (
    <SettingRow
      label={changedAt ? `Last changed on ${formatDateTime(changedAt)}` : 'Data in this browser'}
      description={
        <>
          {describeSize(counts)}
          {earlier && (
            <span className="block">
              {earlier.isCurrent
                ? `Already imported on ${formatDateTime(earlier.at)}.`
                : 'Already imported. The copy is under “Earlier data”.'}
            </span>
          )}
        </>
      }
    >
      <Button
        icon={Download}
        aria-label="Download the data in this browser"
        onClick={() => void downloadBrowserData(exportBrowserData, 'haostudy-browser-data')}
      >
        Download
      </Button>
      <Button icon={HardDriveDownload} aria-busy={isChecking} onClick={() => void check()}>
        {isChecking ? 'Checking…' : 'Import…'}
      </Button>
      {plan && <ImportDialog from="browser" plan={plan} onClose={() => setPlan(null)} />}
    </SettingRow>
  );
}

function KeptRow({ entry: { id, at, reason, counts } }: { entry: LegacyKept }) {
  const occasion = reason === 'replaced' ? 'Replaced' : 'Copied before an update';
  // The very first version did not always write down when it was.
  const label = at ? `${occasion} on ${formatDateTime(at)}` : occasion;
  return (
    <SettingRow label={label} description={describeSize(counts)}>
      <Button
        icon={Download}
        aria-label={`Download the data: ${label}`}
        onClick={() =>
          void downloadBrowserData(() => exportKeptBrowserData(id), 'haostudy-browser-data-earlier')
        }
      >
        Download
      </Button>
    </SettingRow>
  );
}
