import { Link2, Network, Pencil, Plus, Spline, Unlink } from 'lucide-react';
import { useEntities } from '@/data';
import { isSameName, type Branch } from '@/domain';
import { Button, IconButton } from '@/shared/ui/Button';
import type { MapSupport } from '../engine';
import type { MapEditing } from './editing';
import type { Target } from './knowledge';
import type { BranchCommands } from './map-menus';

interface BranchBarProps {
  branch: Branch;
  target: Target | null;
  editing: MapEditing;
  commands: BranchCommands;
  support: MapSupport | undefined;
  onCreated: (link: string) => void;
}

/** Below the selected branch: what it leads to, and what it can be connected with. */
export function BranchBar({
  branch,
  target,
  editing,
  commands: { open, link, related },
  support,
  onCreated,
}: BranchBarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Branch"
      className="flex max-w-lg items-center gap-0.5 rounded-lg bg-raised p-1 shadow-popup"
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {open ? (
        <>
          <Button size="sm" variant="ghost" className="min-w-0 shrink" onClick={open}>
            <span className="max-w-56 truncate">
              {target ? (target.title ?? `This ${target.type} no longer exists`) : branch.link}
            </span>
          </Button>
          <IconButton
            size="sm"
            icon={Unlink}
            label="Remove link"
            onClick={() => editing.unlink(branch.id)}
          />
        </>
      ) : (
        support &&
        link && <LinkButtons branch={branch} support={support} link={link} onCreated={onCreated} />
      )}
      {related && (
        <Button
          size="sm"
          variant="ghost"
          icon={Network}
          title="Add concepts that it is connected with"
          onClick={({ currentTarget }) => related(currentTarget)}
        >
          Related…
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        icon={Spline}
        title="Connect with another branch"
        onClick={() => editing.connectFrom(branch.id)}
      >
        Connect
      </Button>
      <IconButton
        size="sm"
        icon={Pencil}
        label="Edit words"
        shortcut="f2"
        onClick={() => editing.write(branch.id)}
      />
    </div>
  );
}

function LinkButtons({
  branch,
  support,
  link,
  onCreated,
}: Pick<BranchBarProps, 'branch' | 'onCreated'> & {
  support: MapSupport;
  link: NonNullable<BranchCommands['link']>;
}) {
  const words = branch.text.trim();
  const existing = useEntities(({ concepts }) =>
    words
      ? [...concepts.values()].find(
          ({ title, archivedAt }) => archivedAt === null && isSameName(title, words),
        )
      : undefined,
  );
  return (
    <>
      {!existing && words && (
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          onClick={() => onCreated(support.createConcept(words))}
        >
          Create concept
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        icon={Link2}
        onClick={({ currentTarget }) => link(currentTarget)}
      >
        Lead to…
      </Button>
    </>
  );
}
