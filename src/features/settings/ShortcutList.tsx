import { HAS_QUESTIONS } from '@/shared/config/space';
import { formatShortcut, SHORTCUTS, type Shortcut } from '@/shared/shortcuts';
import { cn } from '@/shared/lib/cn';
import { Kbd } from '@/shared/ui/Kbd';

const LISTED = Object.values<Shortcut>(SHORTCUTS).filter(
  ({ group, isAboutQuestions }) => HAS_QUESTIONS || !(isAboutQuestions || group === 'Practice'),
);

/** Every shortcut of the workspace, grouped by where it applies. */
export function ShortcutList({ className }: { className?: string }) {
  const groups = Object.groupBy(LISTED, (shortcut) => shortcut.group);
  return (
    <div className={cn('columns-2 gap-10', className)}>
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
  );
}
