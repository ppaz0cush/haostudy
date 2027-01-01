import type { Permission } from '@/contract';
import { RadioGroup } from '@/shared/ui/RadioGroup';

const CHOICES: readonly { value: Permission; label: string; hint: string }[] = [
  {
    value: 'read',
    label: 'Read only',
    hint: 'Sees everything, also settings, history and the trash. Changes nothing.',
  },
  {
    value: 'write',
    label: 'Read and write',
    hint: 'Also does what you do in the app, when you ask for it. Only you can draw, make something public, delete for good and connect AIs.',
  },
];

/** What an AI or a program may do, before it gets access. */
export function PermissionChoice({
  value,
  onValueChange,
}: {
  value: Permission;
  onValueChange: (value: Permission) => void;
}) {
  return (
    <RadioGroup
      label="What it may do"
      value={value}
      onValueChange={onValueChange}
      options={CHOICES.map((choice) => ({
        value: choice.value,
        label: (
          <>
            <span
              aria-hidden
              className="mt-0.75 size-3.5 shrink-0 rounded-full border border-line-strong group-data-checked:border-4 group-data-checked:border-accent"
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{choice.label}</span>
              <span className="block text-xs text-fg-muted">{choice.hint}</span>
            </span>
          </>
        ),
      }))}
      className="flex flex-col gap-1.5"
      optionClassName="group flex items-start gap-2.5 rounded-md border border-line px-3 py-2 text-left hover:bg-hover data-checked:border-accent data-checked:bg-accent-soft"
    />
  );
}
