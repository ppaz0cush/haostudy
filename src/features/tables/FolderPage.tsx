import { Folder } from 'lucide-react';
import { Link } from 'react-router';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';

/** `/folders/<id>`, with the table view that `?view=<id>` names. Package A builds it. */
export function FolderPage() {
  useDocumentTitle('Folder');
  return (
    <EmptyState
      icon={Folder}
      title="This folder does not exist"
      action={
        <Link to={routes.start} className="text-accent hover:underline">
          Show everything
        </Link>
      }
      className="flex-1"
    />
  );
}
