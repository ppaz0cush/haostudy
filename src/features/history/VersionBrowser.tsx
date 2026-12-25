import { useState, type ReactNode } from 'react';
import { readVersions, type ContentTable, type ContentVersion } from '@/data';
import type { Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { formatDateTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { useLoaded } from './use-loaded';

interface VersionBrowserProps {
  table: ContentTable;
  id: Id;
  /** Changes whenever there may be other versions. */
  trigger: string;
  onRestore: (revision: number) => Promise<void>;
  /** Shows a version, or the present state for null. */
  children: (revision: number | null) => ReactNode;
}

/** The versions of a text or drawing beside the one that is chosen. */
export function VersionBrowser({ table, id, trigger, onRestore, children }: VersionBrowserProps) {
  const { value, problem, reload } = useLoaded(trigger, () => readVersions(table, id));
  const [chosen, setChosen] = useState<number | null>(null);
  const [isRestoring, setRestoring] = useState(false);

  if (!value) {
    return problem ? <LoadProblem reason={problem} onRetry={reload} /> : <Loading />;
  }
  const { current, earlier } = value;
  if (!current && earlier.length === 0) {
    return (
      <EmptyState
        title="Nothing was written yet"
        description="As soon as there is a text, its earlier versions are kept here."
      />
    );
  }
  // The chosen version may have been thinned out since, and there may be nothing but earlier versions.
  const version =
    earlier.find(({ revision }) => revision === chosen) ?? (current ? null : earlier[0]!);

  const restore = async (revision: number) => {
    setRestoring(true);
    await onRestore(revision);
    setRestoring(false);
  };

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-60 shrink-0 flex-col border-r border-line">
        <ul aria-label="Versions" className="min-h-0 flex-1 overflow-y-auto p-2">
          {current && (
            <VersionItem
              title="Present version"
              version={current}
              isChosen={version === null}
              onChoose={() => setChosen(null)}
            />
          )}
          {earlier.map((item) => (
            <VersionItem
              key={item.revision}
              title={formatDateTime(item.writtenAt)}
              version={item}
              isChosen={item === version}
              onChoose={() => setChosen(item.revision)}
            />
          ))}
        </ul>
        <p className="border-t border-line px-4 py-2.5 text-xs text-fg-faint">
          {earlier.length === 0 && 'There is no earlier version yet. '}A version is kept about every
          ten minutes while you write. After two days, the text at the end of each day stays, and
          after two months the one at the end of each month.
        </p>
      </div>
      <section aria-label="Preview" className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-5">
          <p className="min-w-0 flex-1 truncate text-fg-muted">
            {version
              ? `Written on ${formatDateTime(version.writtenAt)} by ${version.writtenBy}`
              : 'This is how it is now'}
          </p>
          {version && (
            <Button
              variant="primary"
              disabled={isRestoring}
              onClick={() => void restore(version.revision)}
            >
              Restore this version
            </Button>
          )}
        </header>
        <div
          // Another version starts at its beginning.
          key={version?.revision}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          {children(version?.revision ?? null)}
        </div>
      </section>
    </div>
  );
}

function VersionItem({
  title,
  version: { writtenAt, writtenBy, size },
  isChosen,
  onChoose,
}: {
  title: string;
  version: ContentVersion;
  isChosen: boolean;
  onChoose: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={isChosen}
        onClick={onChoose}
        className={cn(
          'w-full rounded-md px-2 py-1.5 text-left hover:bg-hover',
          isChosen && 'bg-active hover:bg-active',
        )}
      >
        <time dateTime={writtenAt} className="block font-medium">
          {title}
        </time>
        <span className="block truncate text-xs text-fg-faint">
          {writtenBy} · {formatSize(size)}
        </span>
      </button>
    </li>
  );
}

const formatSize = (characters: number): string =>
  characters < 1_000_000
    ? `${Math.max(1, Math.round(characters / 1000)).toLocaleString('en')} kB`
    : `${(characters / 1_000_000).toFixed(1)} MB`;

export function LoadProblem({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <EmptyState
      title="This could not be loaded"
      description={reason}
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}
