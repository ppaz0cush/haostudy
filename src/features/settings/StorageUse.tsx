import { useEffect, useState } from 'react';
import { readStorageUse, type StorageUse } from '@/data';
import { formatSize, plural, reasonOf } from '@/shared/lib/format';
import { SettingRow } from '@/shared/ui/SettingRow';

/** From here on, the user should know before it is too late. */
const ALMOST_FULL = 0.8;

type State = { use: StorageUse } | { problem: string } | null;

/** How much space is used, and how much is left where that is limited: then nothing new can be saved. */
export function StorageUseRows() {
  const [state, setState] = useState<State>(null);
  useEffect(() => {
    readStorageUse().then(
      (use) => setState({ use }),
      (error: unknown) => setState({ problem: reasonOf(error) }),
    );
  }, []);

  if (!state) return <SettingRow label="Space" description="Measuring…" />;
  if ('problem' in state) {
    return <SettingRow label="Space" description={`Not known at the moment: ${state.problem}.`} />;
  }
  const { database, files } = state.use;
  return (
    <>
      <SpaceRow
        label="Space for texts"
        content="Everything except files, with earlier data"
        whenFull="Nothing new can be saved once it is full. Download a backup, and then delete earlier data that you do not need."
        {...database}
      />
      <SpaceRow
        label="Space for files"
        content={plural(files.count, 'image or file', 'images and files')}
        whenFull="No new files can be added once it is full, because Cloudflare would charge for more."
        {...files}
      />
    </>
  );
}

interface SpaceRowProps {
  label: string;
  content: string;
  whenFull: string;
  used: number;
  /** The free plan of Cloudflare has one for the database, the user's own computer does not. */
  limit: number | null;
}

function SpaceRow({ label, content, whenFull, used, limit }: SpaceRowProps) {
  const share = limit ? used / limit : 0;
  return (
    <SettingRow
      label={label}
      description={
        <>
          {`${content}: ${formatSize(used)}${limit ? ` of ${formatSize(limit)}` : ''}.`}
          {share >= ALMOST_FULL && (
            <span className="block text-danger">{`Almost full. ${whenFull}`}</span>
          )}
        </>
      }
    >
      {limit !== null && (
        <span className="text-fg-muted tabular-nums">
          {share < 0.005 ? '< 1' : Math.round(share * 100)}%
        </span>
      )}
    </SettingRow>
  );
}
