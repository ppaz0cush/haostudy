import { Ellipsis, GripVertical } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { ColorName } from '@/domain';
import type { useRowDrag } from '@/shared/hooks/use-row-drag';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { colorEntries } from '@/shared/ui/color-menu';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';

interface NamedRowProps {
  /** What it is: “topic”. */
  kind: string;
  name: string;
  onRename: (name: string) => void;
  /** Left out for something without a color. */
  color?: ColorName;
  onColor?: (color: ColorName) => void;
  /** How deep it is in a tree. */
  level?: number;
  /** What it says behind the name. */
  children?: ReactNode;
  /** `button` is where a popup of an entry belongs. */
  menu: (button: HTMLElement) => MenuEntry[];
  /** With it, the row has a handle to drag it to another place in its list. */
  drag?: ReturnType<typeof useRowDrag>;
  id?: string;
}

/** Something with a name in a list of the settings: it is changed where it stands. */
export function NamedRow(props: NamedRowProps) {
  const { kind, name, onRename, color, onColor, level = 0, children, menu, drag, id = '' } = props;
  const row = useRef<HTMLLIElement>(null);
  const handle = drag?.handleFor(id);
  return (
    <li
      ref={row}
      {...drag?.rowFor(id)}
      className={cn(
        'group relative flex min-h-9 items-center gap-2 border-b border-line py-1',
        drag?.lookOf(id),
      )}
      style={{ paddingLeft: `${level * 1.5}rem` }}
    >
      {handle && (
        <span
          {...handle}
          onDragStart={(event) => {
            if (row.current) event.dataTransfer.setDragImage(row.current, 8, 16);
            handle.onDragStart(event);
          }}
          title="Drag to another place"
          className="-mr-1 flex h-6 cursor-grab items-center text-fg-faint opacity-0 group-hover:opacity-100"
        >
          <GripVertical size={14} aria-hidden />
        </span>
      )}
      {color && onColor && (
        <button
          type="button"
          aria-label={`Color of ${name}`}
          onClick={(event) => openMenu(event.currentTarget, colorEntries(color, onColor))}
          className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-hover"
        >
          <Dot tone={color} className="size-3" />
        </button>
      )}
      <div className="min-w-0 flex-1 pr-1">
        <InlineEdit
          label={`Name of the ${kind}`}
          value={name}
          required
          onCommit={onRename}
          className="font-medium"
        />
      </div>
      <span className="shrink-0 text-xs text-fg-faint">{children}</span>
      <IconButton
        icon={Ellipsis}
        size="sm"
        label={`Actions for ${name}`}
        onClick={(event) => openMenu(event.currentTarget, menu(event.currentTarget))}
      />
    </li>
  );
}
