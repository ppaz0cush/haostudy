import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { closeHistory, useOpenHistory } from './history-session';

const HistoryDialog = lazy(() =>
  import('./pages').then((module) => ({ default: module.HistoryDialog })),
);

/** Mounted once in the app shell, so that every menu can open the history. */
export function HistoryHost() {
  return <OpenHistory key={useLocation().key} />;
}

/** Closes with the page that it was opened on. */
function OpenHistory() {
  const conceptId = useOpenHistory((state) => state.conceptId);
  useEffect(() => closeHistory, []);
  if (!conceptId) return null;
  return (
    <ErrorBoundary inDialog onClose={closeHistory}>
      <Suspense>
        <HistoryDialog key={conceptId} conceptId={conceptId} />
      </Suspense>
    </ErrorBoundary>
  );
}
