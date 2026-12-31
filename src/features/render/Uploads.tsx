import { CircleAlert, LoaderCircle, X } from 'lucide-react';
import { useEffect } from 'react';
import { Button, IconButton } from '@/shared/ui/Button';
import { forgetUpload, useAdding } from './add-pages';

const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/** What is not public yet, above the list. Only this window has it, so the browser asks before it is closed. */
export function Uploads() {
  const { uploads } = useAdding();
  const isEmpty = uploads.length === 0;
  useEffect(() => {
    if (isEmpty) return;
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isEmpty]);
  if (isEmpty) return null;
  return (
    <ul
      aria-label="Not public yet"
      className="max-h-[30vh] shrink-0 overflow-y-auto border-t border-line"
    >
      {uploads.map(({ id, title, problem, tryAgain }) => (
        <li key={id} className="flex min-h-9 items-center gap-2 px-3 py-1">
          {problem === null ? (
            <LoaderCircle size={15} aria-hidden className="shrink-0 animate-spin text-fg-faint" />
          ) : (
            <CircleAlert size={15} aria-hidden className="shrink-0 text-danger" />
          )}
          <span className="truncate font-medium">{title}</span>
          <span role="status" className="min-w-0 flex-1 truncate text-fg-muted">
            {problem === null ? 'Saving…' : `Not public yet. ${problem}`}
          </span>
          {problem !== null && (
            <>
              <Button size="sm" onClick={tryAgain}>
                Try again
              </Button>
              <IconButton
                icon={X}
                size="sm"
                label={`Do not add “${title}”`}
                onClick={() => forgetUpload(id)}
              />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
