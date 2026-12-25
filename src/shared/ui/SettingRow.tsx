import type { ReactNode } from 'react';

/** One setting: what it does on the left, how it is set on the right. */
export function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-8 border-b border-line py-2.5 last:border-0">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {description && <p className="mt-0.5 text-fg-muted">{description}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

export function SettingGroup({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="mb-8">
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-fg-muted">{description}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}
