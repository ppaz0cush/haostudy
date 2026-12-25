import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type Ref } from 'react';
import { IconButton } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';

interface PasswordInputProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Tells password managers whether to fill it in or to suggest one. */
  autoComplete: 'current-password' | 'new-password';
  autoFocus?: boolean;
  hint?: string;
  ref?: Ref<HTMLInputElement>;
}

export function PasswordInput({
  label,
  value,
  onValueChange,
  autoComplete,
  autoFocus,
  hint,
  ref,
}: PasswordInputProps) {
  const id = useId();
  const [isVisible, setIsVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div data-private className="relative mt-1">
        <Input
          ref={ref}
          id={id}
          type={isVisible ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          spellCheck={false}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => onValueChange(event.target.value)}
          className="h-8.5 pr-9"
        />
        <IconButton
          icon={isVisible ? EyeOff : Eye}
          label={isVisible ? 'Hide password' : 'Show password'}
          size="sm"
          className="absolute top-1/2 right-1.5 -translate-y-1/2"
          onClick={() => setIsVisible(!isVisible)}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Password managers want to know whom a password belongs to, although there is only one user. */
export const UsernameForManagers = () => (
  <input type="text" name="username" autoComplete="username" value="HaoStudy" readOnly hidden />
);
