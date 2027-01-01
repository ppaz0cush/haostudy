import type { Concept } from '@/domain';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { conceptActions } from './concept-actions';

/** A quick note about what he did not remember. */
export const editMissed = (anchor: PopupAnchor, { id, missed }: Concept): void =>
  openPopover(anchor, (close) => (
    <div className="w-80 p-2.5">
      <InlineEdit
        label="Missed"
        value={missed}
        wrap
        autoFocus
        placeholder="What you did not remember"
        onCommit={(next) => conceptActions.update([id], { missed: next }, 'Write what was missed')}
        onDone={close}
        className="mx-0 w-full"
      />
    </div>
  ));
