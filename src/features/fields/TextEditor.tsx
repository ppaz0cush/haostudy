import { useState } from 'react';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { useLive, type Live } from '@/shared/lib/live';
import { Textarea } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

const SAVE_DELAY = 600;

interface TextEditorProps {
  label: string;
  value: Live<string>;
  placeholder?: string | undefined;
  onChange: (text: string) => void;
}

/** A text in a popover, with line breaks. It is saved while he types, and Escape keeps it: it can be long, and no version from before is worth losing it. */
export const openTextEditor = (anchor: PopupAnchor, props: TextEditorProps): void =>
  openPopover(anchor, (close) => <TextEditor {...props} onClose={close} />);

function TextEditor({
  label,
  value,
  placeholder,
  onChange,
  onClose,
}: TextEditorProps & { onClose: () => void }) {
  const stored = useLive(value);
  // What another tab writes meanwhile is shown, as long as he has typed nothing himself.
  const [draft, setDraft] = useState<string | null>(null);
  const saving = useDebouncedCallback((text: string) => {
    const next = text.trim();
    if (next !== value.get()) onChange(next);
  }, SAVE_DELAY);
  return (
    <div className="w-88 p-2">
      <Textarea
        aria-label={label}
        placeholder={placeholder}
        autoFocus
        rows={2}
        value={draft ?? stored}
        onFocus={({ currentTarget: field }) =>
          field.setSelectionRange(field.value.length, field.value.length)
        }
        onChange={({ target }) => {
          setDraft(target.value);
          saving.call(target.value);
        }}
        onBlur={saving.flush}
        onKeyDown={(event) => {
          const isDone =
            event.key === 'Escape' ||
            (event.key === 'Enter' && (event.ctrlKey || event.metaKey));
          if (!isDone || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          saving.flush();
          onClose();
        }}
        className="field-sizing-content max-h-80 min-h-20 resize-none px-2.5"
      />
    </div>
  );
}
