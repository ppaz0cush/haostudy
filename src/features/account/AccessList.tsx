import { Bot, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Permission } from '@/contract';
import { changePermission, revokeAccess, type AccessEntry } from '@/data';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { formatDateTime, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { confirm, tell } from '@/shared/ui/overlays';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { SettingGroup } from '@/shared/ui/SettingRow';

const PERMISSIONS: readonly { value: Permission; label: string }[] = [
  { value: 'read', label: 'Read only' },
  { value: 'write', label: 'Read and write' },
];

interface AccessListProps {
  entries: readonly AccessEntry[] | undefined;
  problem: string | undefined;
  onChanged: () => void;
}

/** It only shows what the server says, also after a change, because the server decides who has access. */
export function AccessList({ entries, problem, onChanged }: AccessListProps) {
  return (
    <SettingGroup
      title="Who has access"
      description={
        <>
          What you change here counts at once. An AI that is not used for 90 days has to be
          connected again. Everything that they do with your data is listed in{' '}
          <Link to={routes.aiActivity()} className="text-accent hover:underline">
            AI activity
          </Link>
          , where you can undo it.
        </>
      }
    >
      {problem ? (
        // What was loaded before may not be true any more.
        <div role="alert">
          <LoadProblem reason={problem} onRetry={onChanged} />
        </div>
      ) : !entries ? (
        <Loading label="Loading who has access…" />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="Only you have access"
          description="What you connect appears here."
        />
      ) : (
        <ul>
          {entries.map((entry) => (
            <AccessRow key={entry.id} entry={entry} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </SettingGroup>
  );
}

function AccessRow({ entry, onChanged }: { entry: AccessEntry; onChanged: () => void }) {
  const { id, kind, name, permission, address, createdAt, lastUsedAt } = entry;
  /** Until the list has been loaded again, which brings a new entry. */
  const [saved, setSaved] = useState<AccessEntry | null>(null);
  const isSaving = saved === entry;
  const isAi = kind === 'ai';
  const Icon = isAi ? Bot : KeyRound;
  const since = formatDateTime(createdAt);

  const change = async (next: Permission) => {
    if (isSaving) return;
    setSaved(entry);
    try {
      await changePermission(id, next);
    } catch (error) {
      void tell(`“${name}” could not be changed`, reasonOf(error));
    }
    onChanged();
  };
  const end = async () => {
    const isConfirmed = await confirm(
      isAi
        ? {
            title: `Disconnect “${name}”?`,
            description: `Connected on ${since}. After this, it has no access any more. What it has written stays, and you can connect it again.`,
            confirmLabel: 'Disconnect',
            danger: true,
          }
        : {
            title: `Delete the key “${name}”?`,
            description: `Created on ${since}. After this, the program that uses it has no access any more. What it has written stays. The key cannot be brought back, but you can create a new one.`,
            confirmLabel: 'Delete key',
            danger: true,
          },
    );
    if (!isConfirmed) return;
    try {
      await revokeAccess(id);
    } catch (error) {
      void tell(`“${name}” could not be ${isAi ? 'disconnected' : 'deleted'}`, reasonOf(error));
    }
    onChanged();
  };

  return (
    <li className="flex gap-2.5 border-b border-line py-2.5 last:border-0">
      <Icon size={15} aria-hidden className="mt-0.75 shrink-0 text-fg-muted" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-0 grow basis-60 wrap-anywhere">
          <p className="font-medium">
            <bdi>{name}</bdi>
          </p>
          <p className="mt-0.5 text-fg-muted">
            {!isAi ? 'Key' : address ? `AI at ${address}` : 'AI on your computer'} ·{' '}
            {lastUsedAt === createdAt ? (
              'Never used'
            ) : (
              <>
                Last used <RelativeTime at={lastUsedAt} />
              </>
            )}
          </p>
          <p className="text-fg-muted">
            Since {since} ·{' '}
            <Link
              to={routes.aiActivity({ actor: `${isAi ? 'AI' : 'key'}: ${name}` })}
              aria-label={`What ${name}, since ${since}, has done`}
              className="text-accent hover:underline"
            >
              What it has done
            </Link>
          </p>
        </div>
        <div
          aria-busy={isSaving}
          className={cn('flex flex-wrap items-center gap-2', isSaving && 'opacity-60')}
        >
          <Segmented
            // Two can have the same name.
            label={`What ${name}, since ${since}, may do`}
            value={permission}
            options={PERMISSIONS}
            onValueChange={(next) => void change(next)}
          />
          <Button
            aria-label={`${isAi ? 'Disconnect' : 'Delete'} ${name}, since ${since}`}
            onClick={() => void end()}
            className="w-26"
          >
            {isAi ? 'Disconnect…' : 'Delete…'}
          </Button>
        </div>
      </div>
    </li>
  );
}
