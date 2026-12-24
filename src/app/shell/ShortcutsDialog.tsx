import { ShortcutList } from '@/features/settings';
import { Dialog } from '@/shared/ui/Dialog';

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Keyboard shortcuts"
      className="w-[min(46rem,calc(100vw-2rem))]"
    >
      <ShortcutList className="overflow-y-auto px-4 pb-4" />
    </Dialog>
  );
}
