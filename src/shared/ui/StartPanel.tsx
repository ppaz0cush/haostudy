import type { ReactNode } from 'react';

/** The frame of everything that is shown before the workspace is open. */
export function StartPanel({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className="flex h-full flex-col items-center overflow-y-auto px-6 py-10">
      <div className="my-auto w-full max-w-100">
        <img src="/favicon.svg" alt="" className="mb-5 size-9" />
        <h1 className="text-xl font-semibold wrap-anywhere">{title}</h1>
        {description && <div className="mt-1.5 text-fg-muted">{description}</div>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
