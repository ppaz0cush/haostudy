import type { ReactNode } from 'react';

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-4 border-t border-line pt-3">
      <h3 className="mb-2 leading-6 font-semibold">{title}</h3>
      {children}
    </section>
  );
}
