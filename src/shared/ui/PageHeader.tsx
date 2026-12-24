import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  /** Short facts such as the number of rows. */
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, meta, actions }: PageHeaderProps) {
  return (
    <header className="flex h-11 shrink-0 items-center gap-2.5 px-4">
      {typeof title === 'string' ? (
        <h1 className="truncate text-lg font-semibold">{title}</h1>
      ) : (
        title
      )}
      {meta && <span className="truncate text-fg-faint">{meta}</span>}
      {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  );
}
