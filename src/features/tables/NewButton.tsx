import { Plus } from 'lucide-react';
import { NEW_ENTRIES, type NewConceptGiven } from '@/features/concepts';
import { Button } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';

/** “+ New”: everything that can be made, in a menu. `given` is what the table view asks every concept for. */
export function NewButton({ given }: { given: NewConceptGiven }) {
  const entries = NEW_ENTRIES.all();
  if (entries.length === 0) return null;
  return (
    <Button
      variant="primary"
      icon={Plus}
      aria-haspopup="menu"
      onClick={({ currentTarget: button }) =>
        openMenu(
          button,
          entries.map(({ label, icon, start }) => ({
            label,
            icon,
            onSelect: () => start(button, given),
          })),
        )
      }
    >
      <span className="@max-md:sr-only">New</span>
    </Button>
  );
}
