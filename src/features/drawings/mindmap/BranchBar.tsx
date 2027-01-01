import { Network, Pencil, Spline } from 'lucide-react';
import type { Branch } from '@/domain';
import { Button, IconButton } from '@/shared/ui/Button';
import { ConceptButtons } from '../nodes/ConceptButtons';
import type { MapEditing } from './editing';
import type { Target } from './knowledge';
import type { BranchCommands } from './map-menus';

interface BranchBarProps {
  branch: Branch;
  target: Target | null;
  editing: MapEditing;
  commands: BranchCommands;
  /** The button is gone after the click, and the keys are for the map again. */
  onDone: () => void;
}

/** Below the selected branch: what it leads to, and what it can be connected with. */
export function BranchBar({
  branch,
  target,
  editing,
  commands: { link, related, makeConcept, note },
  onDone,
}: BranchBarProps) {
  return (
    <>
      <ConceptButtons
        words={branch.text}
        conceptId={target && target.title !== null ? target.id : null}
        isPointing={branch.link !== undefined}
        hasNote={branch.note !== undefined}
        onMakeConcept={
          makeConcept &&
          (() => {
            makeConcept();
            onDone();
          })
        }
        onPoint={link}
        onTakeOff={() => {
          editing.unlink(branch.id);
          onDone();
        }}
        onNote={note}
        // A letter alone is written on the branch.
        noteKey="alt+n"
      />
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
        onClick={() => {
          editing.connectFrom(branch.id);
          onDone();
        }}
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
    </>
  );
}
