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
      {/* Beside the side panel in a small window, the buttons go on below instead of being cut off. */}
      <div className="flex min-h-11 items-center gap-x-2.5 gap-y-1 px-4 py-1 @max-xl:flex-wrap">
        {typeof title === 'string' ? (
          <h1 className="truncate text-lg font-semibold">{title}</h1>
        ) : (
          title
        )}
        {/* It gives way before the title does. */}
        {meta && <span className="shrink-99 truncate text-fg-faint @max-3xl:hidden">{meta}</span>}
        {actions && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5 @max-xl:shrink @max-xl:flex-wrap @max-xl:justify-end">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}
