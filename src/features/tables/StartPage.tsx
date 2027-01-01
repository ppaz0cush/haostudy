import { Folder } from 'lucide-react';
import { Navigate } from 'react-router';
import { useEntities } from '@/data';
import { itemsIn } from '@/domain';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { openNewFolder } from './folder-actions';
import { useFolderMemory } from './folder-memory';

/** Where Tech and Life open: the folder that was open last, else the first one. */
export function StartPage() {
  const folders = useEntities((state) => state.folders);
  const lastId = useFolderMemory((state) => state.lastFolderId);
  const folder = folders.get(lastId ?? '') ?? itemsIn(folders, null)[0];
  useDocumentTitle('Folders');
  if (folder) return <Navigate to={routes.folder(folder.id)} replace />;
  return (
    <EmptyState
      icon={Folder}
      title="There is no folder"
      description="A folder has table views, which are lists of your concepts. The concepts are all still there, with or without one."
      action={
        <Button
          variant="primary"
          onClick={({ currentTarget }) => openNewFolder(currentTarget, null)}
        >
          New folder
        </Button>
      }
      className="flex-1"
    />
  );
}
