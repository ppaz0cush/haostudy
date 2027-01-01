import { Ellipsis, Folder as FolderIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useEntities } from '@/data';
import { itemsAbove, onOneLine, tableViewsIn, type Folder, type Id } from '@/domain';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { folderActions, folderMenu } from './folder-actions';
import { rememberFolder, useFolderMemory } from './folder-memory';
import { openStored } from './open-view';
import { TableViewPane } from './TableViewPane';
import { openNewView } from './view-actions';
import { ViewTabs } from './ViewTabs';

/** `/folders/<id>`, with the table view that `?view=<id>` names, else the one that was open last. */
export function FolderPage() {
  const { folderId = '' } = useParams();
  const folder = useEntities((state) => state.folders.get(folderId));
  useDocumentTitle(folder ? onOneLine(folder.name) : 'Folder');
  if (folder) return <OpenFolder key={folderId} folder={folder} />;
  return (
    <EmptyState
      icon={FolderIcon}
      title="This folder no longer exists"
      description="No concept was deleted with it. The folder is in the trash."
      action={
        <Link to={routes.start} className="text-accent hover:underline">
          Show another folder
        </Link>
      }
      className="flex-1"
    />
  );
}

function OpenFolder({ folder }: { folder: Folder }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const all = useEntities((state) => state.tableViews);
  const lastId = useFolderMemory((state) => state.lastViewIds[folder.id]);
  const views = tableViewsIn(all.values(), folder.id);
  const find = (id: Id | null | undefined) => views.find((view) => view.id === id);
  const view = find(params.get('view')) ?? find(lastId) ?? views[0];
  const viewId = view?.id;
  useEffect(() => rememberFolder(folder.id, viewId), [folder.id, viewId]);

  const open = (id: Id) => {
    // What is open beside the table stays there.
    const query = new URLSearchParams(window.location.search);
    query.set('view', id);
    void navigate({ search: query.toString().replaceAll('%3A', ':') });
  };
  const tabs = <ViewTabs folder={folder} views={views} activeId={viewId} onOpen={open} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FolderHeader folder={folder} />
      {view ? (
        <TableViewPane view={openStored(view)} tabs={tabs} />
      ) : (
        <EmptyState
          icon={FolderIcon}
          title="There is no table view in this folder"
          description="A table view is a list of concepts with its own filter, sorting and columns."
          action={
            <Button
              variant="primary"
              onClick={({ currentTarget }) =>
                openNewView(currentTarget, folder.id, ({ id }) => open(id))
              }
            >
              New table view
            </Button>
          }
          className="flex-1"
        />
      )}
    </div>
  );
}

function FolderHeader({ folder }: { folder: Folder }) {
  const folders = useEntities((state) => state.folders);
  const above = itemsAbove(folders, folder.id).toReversed();
  return (
    <PageHeader
      title={
        <nav
          aria-label="Where this folder is"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-lg"
        >
          {above.map(({ id, name }) => (
            <span key={id} className="flex min-w-0 items-center gap-1.5 text-fg-faint">
              <Link to={routes.folder(id)} className="truncate hover:text-fg hover:underline">
                {onOneLine(name)}
              </Link>
              <span aria-hidden>/</span>
            </span>
          ))}
          <div className="max-w-120 min-w-24 flex-1">
            <InlineEdit
              label="Name of the folder"
              value={folder.name}
              required
              onCommit={(name) => folderActions.rename(folder.id, name)}
              className="font-semibold"
            />
          </div>
        </nav>
      }
      actions={
        <IconButton
          icon={Ellipsis}
          label="What can be done with this folder"
          onClick={({ currentTarget: anchor }) => openMenu(anchor, folderMenu(folder, anchor))}
        />
      }
    />
  );
}
