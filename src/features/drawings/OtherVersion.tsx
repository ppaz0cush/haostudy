import { deleteDrawingVersion, switchDrawingVersion } from '@/data';
import type { Drawing, DrawingContent } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';

/** When the same thing was changed in two places at the same time, and the later change is shown. Everything else is from both (`joinDrawings`). */
export function OtherVersion({
  drawing: { id, conflicts },
  flush,
}: {
  drawing: Drawing;
  /** Saves what was drawn last. */
  flush: () => void;
}) {
  const [other] = conflicts;
  if (!other) return null;
  const deleteVersion = async (version: DrawingContent) => {
    const confirmed = await confirm({
      title: 'Delete the other version?',
      description: 'The version you see now stays. This cannot be undone.',
      confirmLabel: 'Delete it',
      danger: true,
    });
    if (confirmed) deleteDrawingVersion(id, version);
  };
  return (
    <div role="status" className="flex items-center gap-2">
      <span className="text-fg-muted">The same thing was changed in two places.</span>
      <Button
        onClick={() => {
          flush();
          switchDrawingVersion(id);
        }}
      >
        Show the other version
      </Button>
      <Button variant="danger" onClick={() => void deleteVersion(other)}>
        Delete the other version
      </Button>
    </div>
  );
}
