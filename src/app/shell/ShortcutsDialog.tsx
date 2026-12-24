import { formatShortcut, SHORTCUTS, type Shortcut } from '@/shared/shortcuts';
import { Dialog } from '@/shared/ui/Dialog';
import { Kbd } from '@/shared/ui/Kbd';

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const groups = Object.groupBy(Object.values<Shortcut>(SHORTCUTS), (shortcut) => shortcut.group);
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Keyboard shortcuts"
      className="w-[min(46rem,calc(100vw-2rem))]"
    >
      <div className="columns-2 gap-8 overflow-y-auto px-4 pb-4">
        {Object.entries(groups).map(([group, shortcuts]) => (
          <section key={group} className="mb-4 break-inside-avoid">
            <h3 className="mb-1 text-xs font-medium text-fg-faint">{group}</h3>
            <dl>
              {shortcuts?.map((shortcut) => (
                <div key={shortcut.label} className="flex h-6.5 items-center justify-between gap-4">
                  <dt>{shortcut.label}</dt>
                  <dd>
                    <Kbd>{formatShortcut(shortcut.keys)}</Kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
