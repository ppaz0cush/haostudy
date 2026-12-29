import { Check, CloudAlert, LoaderCircle } from 'lucide-react';
import { persistence, reloadPage, useAccess, useComputer, useSaveStatus } from '@/data';
import { downloadBackup } from '@/features/settings';
import { plural } from '@/shared/lib/format';
import { useHasWaitingInput } from '@/shared/lib/waiting-input';
import { Button } from '@/shared/ui/Button';

/** For some seconds there is no server then, and everything is saved right after. */
const useIsChangingVersion = () =>
  useComputer(({ status }) => Boolean(status?.version?.isChanging));

/** Quiet while everything works. Problems are shown by SaveErrorBar instead. */
export function SaveIndicator({ iconOnly = false }: { iconOnly?: boolean }) {
  const status = useSaveStatus();
  const isTyping = useHasWaitingInput();
  const isChanging = useIsChangingVersion();
  const isPending =
    (isTyping && status.phase === 'saved') || (isChanging && status.phase === 'error');
  const phase = isPending ? 'pending' : status.phase;
  const saved = phase === 'saved';
  const Icon = phase === 'error' ? CloudAlert : saved ? Check : LoaderCircle;
  const label = {
    saved: 'All changes saved',
    pending: 'Saving…',
    saving: 'Saving…',
    error: 'Not saved',
  }[phase];
  return (
    <span
      role="status"
      title={label}
      data-phase={phase}
      className={
        phase === 'error'
          ? 'flex items-center gap-1.5 text-xs text-danger'
          : 'flex items-center gap-1.5 text-xs text-fg-faint'
      }
    >
      <Icon size={iconOnly ? 16 : 13} aria-hidden />
      <span className={iconOnly ? 'sr-only' : undefined}>{saved ? 'Saved' : label}</span>
    </span>
  );
}

export function SaveErrorBar() {
  const { phase, unsaved, error, refused, isSecured } = useSaveStatus();
  const { problem } = useAccess();
  const isChanging = useIsChangingVersion();
  if (isChanging) return null;
  if (phase !== 'error' && !(error && unsaved > 0)) return null;
  const isRefused = refused > 0 && refused === unsaved;
  return (
    <div
      role="alert"
      className="flex min-h-9 shrink-0 items-center gap-2 bg-danger-soft px-4 py-1 text-danger"
    >
      <CloudAlert size={15} aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {!isSecured &&
          'Leave this page open: this browser has no space left for what is not saved. '}
        {plural(unsaved, 'change')} could not be saved ({error}).{' '}
        {isSecured &&
          (isRefused
            ? 'Nothing is lost: everything else was saved, and this stays in this browser and is retried every few minutes.'
            : 'Nothing is lost: saving is retried automatically, even after a restart.')}
      </span>
      {problem === 'signed-out' ? (
        <Button size="sm" onClick={() => useAccess.setState({ isAsking: true })}>
          Sign in
        </Button>
      ) : problem === 'outdated' ? (
        <Button size="sm" onClick={() => void reloadPage()}>
          Reload
        </Button>
      ) : (
        <Button size="sm" onClick={() => void persistence.flush()}>
          Retry now
        </Button>
      )}
      <Button size="sm" onClick={() => void downloadBackup()}>
        Download backup
      </Button>
    </div>
  );
}
