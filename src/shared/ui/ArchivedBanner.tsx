import { ArchiveRestore } from 'lucide-react';
import { Button } from './Button';

export function ArchivedBanner({ noun, onRestore }: { noun: string; onRestore: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2 rounded-md bg-hover px-2.5 py-1 text-fg-muted">
      <span className="flex-1">This {noun} is archived.</span>
      <Button size="sm" icon={ArchiveRestore} onClick={onRestore}>
        Restore
      </Button>
    </div>
  );
}
