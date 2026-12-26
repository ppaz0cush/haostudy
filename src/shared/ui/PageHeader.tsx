import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  /** Short facts such as the number of rows. */
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, meta, actions }: PageHeaderProps) {
  return (
    <header className="@container shrink-0">
      <div className="flex min-h-11 items-center gap-2.5 px-4 py-1">
        {typeof title === 'string' ? (
          <h1 className="truncate text-lg font-semibold">{title}</h1>
        ) : (
          title
        )}
        {meta && <span className="truncate text-fg-faint @max-3xl:hidden">{meta}</span>}
        {actions && <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
    </header>
  );
}
