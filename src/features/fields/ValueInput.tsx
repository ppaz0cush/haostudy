import { useRef, useState } from 'react';
import { useUncommittedInput } from '@/shared/hooks/use-uncommitted-input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';

interface ValueInputProps {
  type: 'number' | 'date';
  label: string;
  value: string;
  /** Called when he is done: with a number, a day, or nothing when he takes it away. */
  onChange: (value: string) => void;
}

/** One short value in a popover. Leaving it in any way keeps what is written, except with Escape. */
export const openValueInput = (anchor: PopupAnchor, props: ValueInputProps): void =>
  openPopover(anchor, (close) => <ValueInput {...props} onDone={close} />);

function ValueInput({
  type,
  label,
  value,
  onChange,
  onDone,
}: ValueInputProps & { onDone: () => void }) {
  const [draft, setDraft] = useState({ text: value, isHalfWritten: false });
  const saved = useRef(value);
  /** The field disappears after Escape and “Clear”, which would save it. */
  const isOver = useRef(false);
  const save = (text: string) => {
    if (text === saved.current) return;
    saved.current = text;
    onChange(text);
  };
  const input = useUncommittedInput(() => {
    // For something half written, the browser says that there is nothing. What was there before stays then.
    if (!isOver.current && !draft.isHalfWritten) save(draft.text);
  });
  const leave = () => {
    isOver.current = true;
    input.clear();
  };
  return (
    <form
      className="flex w-60 items-center gap-1.5 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <Input
        type={type}
        step={type === 'number' ? 'any' : undefined}
        // Without a limit, the browser takes years with more digits.
        max={type === 'date' ? '9999-12-31' : undefined}
        aria-label={label}
        autoFocus
        // Whoever types at once writes another one.
        onFocus={({ currentTarget }) => currentTarget.select()}
        value={draft.text}
        onChange={({ target }) => {
          setDraft({ text: target.value, isHalfWritten: target.validity.badInput });
          input.note();
        }}
        onBlur={input.commit}
        onKeyDown={(event) => {
          if (event.key === 'Escape') leave();
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          leave();
          save('');
          onDone();
        }}
      >
        Clear
      </Button>
    </form>
  );
}
