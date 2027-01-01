import { useState } from 'react';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';

interface ValueInputProps {
  type: 'number' | 'date';
  label: string;
  value: string;
  /** Called with each change: a number, a day, or nothing when he takes it away. */
  onChange: (value: string) => void;
}

/** One short value in a popover. */
export const openValueInput = (anchor: PopupAnchor, props: ValueInputProps): void =>
  openPopover(anchor, (close) => <ValueInput {...props} onDone={close} />);

function ValueInput({
  type,
  label,
  value,
  onChange,
  onDone,
}: ValueInputProps & { onDone: () => void }) {
  const [draft, setDraft] = useState(value);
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
        value={draft}
        onChange={({ target }) => {
          setDraft(target.value);
          // The browser says that there is nothing as long as it is half written. What was there before stays then.
          if (!target.validity.badInput) onChange(target.value);
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          onChange('');
          onDone();
        }}
      >
        Clear
      </Button>
    </form>
  );
}
