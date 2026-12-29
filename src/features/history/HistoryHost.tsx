import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { closeHistory, useOpenHistory } from './history-session';

const BoardHistoryDialog = lazy(() =>
  import('./pages').then((module) => ({ default: module.BoardHistoryDialog })),
);
const HistoryDialog = lazy(() =>
  import('./pages').then((module) => ({ default: module.HistoryDialog })),
);

/** Mounted once in the app shell, so that every menu can open the history. */
export function HistoryHost() {
  return <OpenHistory key={useLocation().key} />;
}

/** Closes with the page that it was opened on. */
function OpenHistory() {
  const owner = useOpenHistory((state) => state.owner);
  useEffect(() => closeHistory, []);
  if (!owner) return null;
  return (
    <ErrorBoundary inDialog onClose={closeHistory}>
      <Suspense>
        {owner.collection === 'boards' ? (
          <BoardHistoryDialog key={owner.id} id={owner.id} />
        ) : (
          <HistoryDialog key={owner.id} owner={owner} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}
