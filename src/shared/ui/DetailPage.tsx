import type { ReactNode } from 'react';
import { PageHeader } from './PageHeader';

interface DetailPageProps {
  title: string;
  /** Leads back to where the user came from. */
  back: ReactNode;
  actions?: ReactNode;
  /** Properties and related items next to the content. */
  aside: ReactNode;
  children: ReactNode;
}

/** One item on a full page: content for reading and editing, and everything about it beside it. */
export function DetailPage({ title, back, actions, aside, children }: DetailPageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={back} meta={title} actions={actions} />
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="flex gap-10 px-14 pb-24 @max-4xl:flex-col @max-4xl:gap-6 @max-4xl:px-6">
          <article className="mx-auto w-full max-w-(--doc-width) min-w-0 pt-3">{children}</article>
          <aside className="w-80 shrink-0 pt-4 @max-4xl:w-full">{aside}</aside>
        </div>
      </div>
    </div>
  );
}

export function DetailSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="mt-4 border-t border-line pt-3">
      <div className="mb-2 flex h-6 items-center justify-between">
        <h3 className="font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
