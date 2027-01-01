import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

/** Asks for a few words in a popup. They are taken over however it closes, also together with the page. */
export function editWords(
  anchor: PopupAnchor,
  {
    label,
    value,
    placeholder,
    hint,
    onCommit,
  }: {
    label: string;
    value: string;
    placeholder: string;
    hint?: string;
    onCommit: (words: string) => void;
  },
): void {
  openPopover(anchor, (close) => (
    <div className="w-64 px-3 py-2">
      <InlineEdit
        label={label}
        value={value}
        placeholder={placeholder}
        wrap
        autoFocus
        onCommit={onCommit}
        onDone={close}
      />
      {hint && <p className="mt-1.5 text-xs text-fg-faint">{hint}</p>}
    </div>
  ));
}
