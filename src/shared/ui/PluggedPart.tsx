import type { ReactNode } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

/** Around what another feature brings (`shared/lib/registry.ts`). An error in it is told in its place, and everything around it goes on. */
export const PluggedPart = ({ children }: { children: ReactNode }) => (
  <ErrorBoundary
    renderInstead={(reason) => (
      <span role="alert" className="text-danger">{`This could not be shown. ${reason}`}</span>
    )}
  >
    {children}
  </ErrorBoundary>
);
