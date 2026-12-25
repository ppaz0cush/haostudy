import { useEffect, useState } from 'react';
import { readStorageUse, type StorageUse } from '@/data';
import { formatSize, plural, reasonOf } from '@/shared/lib/format';
import { SettingRow } from '@/shared/ui/SettingRow';

/** From here on, the user should know before it is too late. */
const ALMOST_FULL = 0.8;

type State = { use: StorageUse } | { problem: string } | null;

/** How much space is left. When there is none, nothing new can be saved. */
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
        whenFull="Cloudflare charges for what is beyond that, so avoid adding large files."
        {...files}
      />
    </>
  );
}

interface SpaceRowProps {
  label: string;
  content: string;
  /** The database refuses more than its limit. The storage for files accepts more and sends a bill. */
  whenFull: string;
  used: number;
  limit: number;
}

function SpaceRow({ label, content, whenFull, used, limit }: SpaceRowProps) {
  const percent = Math.round((used / limit) * 100);
  return (
    <SettingRow
      label={label}
      description={
        <>
          {`${content}: ${formatSize(used)} of the ${formatSize(limit)} that are free of charge.`}
          {used / limit >= ALMOST_FULL && (
            <span className="block text-danger">{`Almost full. ${whenFull}`}</span>
          )}
        </>
      }
    >
      <span className="text-fg-muted tabular-nums">{percent < 1 ? '< 1' : percent}%</span>
    </SettingRow>
  );
}
