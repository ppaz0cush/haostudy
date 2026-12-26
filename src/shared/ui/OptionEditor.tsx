import { ArrowLeft } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useUncommittedInput } from '../hooks/use-uncommitted-input';
import { IconButton } from './Button';
import { LineInput } from './Input';

interface OptionEditorProps {
  /** Names the field, for example "Topic name". */
  label: string;
  /** Empty for something that does not exist yet. Otherwise it follows every change. */
  name: string;
  onRename: (name: string) => void;
  onDone: () => void;
  /** Offers a way back to the list the option belongs to. */
  backLabel?: string;
  /** What else can be changed. */
  children?: ReactNode;
}

/**
 * Asks for the name of something in a popover, usually of an option in a list. Leaving the field in
 * any way keeps the name, except with Escape. That also restores a name that was saved by switching to another window.
 */
export function OptionEditor({
  label,
  name,
  onRename,
  onDone,
  backLabel,
  children,
}: OptionEditorProps) {
  const [draft, setDraft] = useState(name);
  const saved = useRef(name);
  /** The name before it was saved while the user was still in the field. */
  const replaced = useRef<string | null>(null);
  const isDiscarded = useRef(false);
  const save = () => {
    const next = draft.trim();
    if (!next || next === saved.current || isDiscarded.current) return;
    if (replaced.current === null) replaced.current = saved.current;
    saved.current = next;
    onRename(next);
    // Typing on would create another one.
    if (!name) onDone();
  };
  // A click elsewhere removes the popover before the field is told that it lost the focus.
  const input = useUncommittedInput(save);

  return (
    <form
      className="w-64"
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        isDiscarded.current = true;
        input.clear();
        // Unless it was changed elsewhere in the meantime.
        if (replaced.current && name === saved.current) onRename(replaced.current);
        onDone();
      }}
    >
      <div className="flex items-center gap-1 p-1.5">
        {backLabel && (
          <IconButton icon={ArrowLeft} size="sm" label={backLabel} onClick={() => onDone()} />
        )}
        <LineInput
          aria-label={label}
          placeholder={label}
          autoFocus
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraft(event.target.value);
            input.note();
          }}
          onBlur={(event) => {
            input.commit();
            if (document.activeElement !== event.currentTarget) replaced.current = null;
          }}
        />
      </div>
      {children}
    </form>
  );
}
