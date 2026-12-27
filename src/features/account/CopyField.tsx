import { Check, Copy } from 'lucide-react';
import { useRef, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';

interface CopyFieldProps {
  label: string;
  value: string;
  /** Copying it is what the user is here for. */
  isMain?: boolean;
}

/** A text that is needed somewhere else, with a button that copies it. */
export function CopyField({ label, value, isMain }: CopyFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [outcome, setOutcome] = useState<'copied' | 'refused' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setOutcome('copied');
    } catch {
      // Without permission for the clipboard, the user can still copy what is selected.
      input.current?.focus();
      setOutcome('refused');
    }
  };
  return (
    <div>
      <div className="flex gap-2">
        <Input
          ref={input}
          readOnly
          aria-label={label}
          value={value}
          spellCheck={false}
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 font-mono text-xs"
        />
        <Button
          icon={outcome === 'copied' ? Check : Copy}
          variant={isMain ? 'primary' : 'default'}
          autoFocus={isMain}
          aria-label={`Copy: ${label}`}
          onClick={() => void copy()}
          onBlur={() => setOutcome(null)}
          className="w-22"
        >
          {outcome === 'copied' ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p role="status" className={cn('mt-1.5 text-fg-muted', outcome !== 'refused' && 'sr-only')}>
        {outcome === 'copied' && 'Copied.'}
        {outcome === 'refused' &&
          'This browser does not let the button copy. The text is selected, so press Ctrl+C.'}
      </p>
    </div>
  );
}
