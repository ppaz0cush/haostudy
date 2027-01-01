import {
  findEarlierImport,
  replaceWorkspace,
  summarize,
  summarizeCurrent,
  type EarlierImport,
  type Settings,
  type WorkspaceSnapshot,
} from '@/data';
import { HAS_BOARDS, HAS_QUESTIONS, IS_WIKI, LINE_WORDS, SPACE } from '@/shared/config/space';
import { formatDateTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { replaceData } from './replace-data';

export const KEPT = 'The current data is kept, and you can bring it back here afterwards.';

/** Everything that is ready to replace the current data. */
export interface ImportPlan {
  snapshot: WorkspaceSnapshot;
  source: string;
  settings?: Settings;
  /** In which points it differs from the original, in words for the user. */
  notes: readonly string[];
}

interface ImportDialogProps {
  plan: ImportPlan;
  onClose: () => void;
}

/** Shows what would happen, before anything is replaced. */
export function ImportDialog({ plan, onClose }: ImportDialogProps) {
  const { snapshot, source, settings, notes } = plan;
  const earlier = findEarlierImport(source);
  const start = () => {
    onClose();
    void replaceData({
      label: 'Restoring the backup',
      failure: 'The backup could not be restored',
      run: (onProgress) => replaceWorkspace(snapshot, { source, settings, onProgress }),
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Replace everything with this backup?"
      className="w-[min(32rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button autoFocus={earlier !== null} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" autoFocus={earlier === null} onClick={start}>
            Restore backup
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 overflow-y-auto px-4 pt-1 pb-2">
        <Comparison snapshot={snapshot} />
        {earlier && (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
            {`This backup was already restored ${describeEarlier(earlier)}`}
          </p>
        )}
        {notes.length === 0 ? (
          <p className="text-fg-muted">Everything can be taken over exactly as it is.</p>
        ) : (
          <div className="text-fg-muted">
            <p>Everything can be taken over, except for this. The original stays as it is.</p>
            <ul aria-label="Differences" className="mt-1 list-disc pl-4">
              {notes.map((note) => (
                <li key={note} className="py-0.5">
                  {note}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-fg-muted">
          {KEPT}
          {SPACE === 'main' && ' Appearance and behavior are set as they are in the backup.'}
        </p>
      </div>
    </Dialog>
  );
}

const describeEarlier = ({ isCurrent, at }: EarlierImport): string =>
  isCurrent
    ? `on ${formatDateTime(at)}, and you are working with it now. What you have changed since then is not in it.`
    : `before. With everything that you changed in it, it was put aside on ${formatDateTime(at)}, and you can bring it back under “Earlier data”.`;

/** Two similar sets of data are easy to confuse. */
function Comparison({ snapshot }: { snapshot: WorkspaceSnapshot }) {
  const next = summarize(snapshot.collections);
  const current = summarizeCurrent();
  const date = (value: string | null) => (value ? formatDateTime(value) : 'Never');
  const rows = [
    [IS_WIKI ? 'Wikis' : 'Concepts', next.concepts, current.concepts],
    ...(IS_WIKI ? [] : [[LINE_WORDS.title, next.relationships, current.relationships] as const]),
    ...(HAS_QUESTIONS ? [['Questions', next.questions, current.questions] as const] : []),
    ...(HAS_BOARDS ? [['Boards', next.boards, current.boards] as const] : []),
    ['Last changed', date(next.changedAt), date(current.changedAt)],
  ] as const;
  const isOlder = (next.changedAt ?? '') < (current.changedAt ?? '');
  return (
    <div>
      <table className="w-full text-left tabular-nums">
        <thead>
          <tr className="border-b border-line text-fg-muted">
            <th>
              <span className="sr-only">What it contains</span>
            </th>
            <th className="py-1.5 pr-4 font-medium">This backup</th>
            <th className="py-1.5 font-medium">Current data</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, ...values]) => (
            <tr key={label} className="border-b border-line">
              <th className="py-1.5 pr-4 font-normal text-fg-muted">{label}</th>
              {values.map((value, column) => (
                <td key={column} className="py-1.5 pr-4 last:pr-0">
                  {value.toLocaleString('en')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {isOlder && <p className="mt-2">The current data was changed later than that.</p>}
    </div>
  );
}
