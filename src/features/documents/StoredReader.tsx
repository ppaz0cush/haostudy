import { retryDocument, useDocument } from '@/data';
import type { Id } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { DocumentReader } from './DocumentReader';

/** Loads a stored document and shows it read-only. */
export function StoredReader({ documentId, className }: { documentId: Id; className?: string }) {
  const entry = useDocument(documentId);
  switch (entry.status) {
    case 'loading':
      return <Loading label="Loading document…" />;
    case 'missing':
      return <p className="py-3 text-fg-faint">This document is empty.</p>;
    case 'error':
      return (
        <EmptyState
          title="The document could not be loaded"
          description={entry.message}
          action={<Button onClick={() => retryDocument(documentId)}>Try again</Button>}
        />
      );
    default:
      return <DocumentReader blocks={entry.document.blocks} className={className} />;
  }
}
