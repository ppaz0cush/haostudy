import { ArrowLeft } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useWhenLeaving } from '../hooks/use-when-leaving';
import { IconButton } from './Button';
import { Input } from './Input';

interface OptionEditorProps {
  /** Names the field, for example "Topic name". */
  label: string;
  /** Empty for something that does not exist yet. */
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
 * any way keeps the name, except with Escape.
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
  const isDiscarded = useRef(false);
  const save = () => {
    const next = draft.trim();
    if (!next || next === saved.current || isDiscarded.current) return;
    saved.current = next;
    onRename(next);
  };
  // A click elsewhere removes the popover before the field is told that it lost the focus.
  useWhenLeaving(save);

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
        onDone();
      }}
    >
      <div className="flex items-center gap-1 p-1.5">
        {backLabel && (
          <IconButton icon={ArrowLeft} size="sm" label={backLabel} onClick={() => onDone()} />
        )}
        <Input
          aria-label={label}
          placeholder={label}
          autoFocus
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            save();
            // Typing on would create another one.
            if (!name && saved.current) onDone();
          }}
        />
      </div>
      {children}
    </form>
  );
}
