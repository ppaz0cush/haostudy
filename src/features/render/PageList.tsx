import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  Ellipsis,
  Globe,
  GlobeLock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { RenderPage } from '@/contract';
import { createRenderArchive, loadRenderPages } from '@/data/render';
import { containsWords, queryWords } from '@/domain';
import { useRecheck } from '@/shared/hooks/use-recheck';
import { chooseFiles } from '@/shared/lib/choose-files';
import { downloadArchive } from '@/shared/lib/download';
import { plural } from '@/shared/lib/format';
import { completesSequence, keyOf, SHORTCUTS, useClipboard, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import {
  DataTable,
  sortRows,
  useTableKeys,
  type DataTableHandle,
  type TableLayout,
} from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { SearchInput } from '@/shared/ui/Input';
import { openMenu } from '@/shared/ui/overlays';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import { toast } from '@/shared/ui/toast';
import { addFiles, replaceWith } from './add-pages';
import { AddPageDialog } from './AddPageDialog';
import { LinkDialog } from './LinkDialog';
import {
  attempt,
  copyLink,
  deletePages,
  openPage,
  pageMenu,
  setArchived,
  setPublic,
} from './page-actions';
import { pageColumns } from './page-columns';
import { isWholePage } from './read-pages';
import { SameLinkDialog } from './SameLinkDialog';
import { Uploads } from './Uploads';
import { useDroppedFiles } from './use-dropped-files';

const NEWEST_FIRST: TableLayout = {
  sorting: [{ id: 'created', desc: true }],
  columnWidths: {},
};
const NONE: ReadonlySet<string> = new Set();

/** The address says which of both is shown, so that reloading and going back work. */
type Tab = 'active' | 'archived';
const tabInAddress = (): Tab => (window.location.hash === '#archived' ? 'archived' : 'active');
function showTab(tab: Tab): void {
  if (tab !== tabInAddress()) window.location.hash = tab;
}
function onTabChange(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

type Access = 'all' | 'public' | 'private';

interface PageListProps {
  pages: readonly RenderPage[];
  /** Leads to the other places of the app. */
  switcher: ReactNode;
}

/** Everything that Render shows: all pages, and what can be done with them. */
export function PageList({ pages, switcher }: PageListProps) {
  const tab = useSyncExternalStore(onTabChange, tabInAddress);
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState<Access>('all');
  const [selection, setSelection] = useState(NONE);
  const [layout, setLayout] = useState(NEWEST_FIRST);
  /** The columns in an order that was chosen here, without those that were hidden. */
  const [shown, setShown] = useState<readonly string[]>();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'add' | { linkOf: string } | null>(null);
  const [isPacking, setIsPacking] = useState(false);
  const table = useRef<DataTableHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  const goToTable = useTableKeys(table);
  // What was chosen in one list is not seen in the other.
  useEffect(() => onTabChange(() => setSelection(NONE)), []);

  const words = queryWords(query);
  const isSearching = words.length > 0;
  const rows = pages.filter(
    (page) =>
      (access === 'all' || page.isPublic === (access === 'public')) &&
      (isSearching
        ? containsWords(`${page.title} ${page.link}`, words)
        : page.isArchived === (tab === 'archived')),
  );
  const selected = rows.filter(({ id }) => selection.has(id));
  const archived = pages.filter(({ isArchived }) => isArchived).length;
  const allColumns = useMemo(
    () =>
      pageColumns({
        renamingId,
        onRenamed: () => setRenamingId(null),
        marksArchived: isSearching,
      }),
    [renamingId, isSearching],
  );
  const columns = useMemo(
    () => shown?.flatMap((id) => allColumns.find((column) => column.id === id) ?? []) ?? allColumns,
    [shown, allColumns],
  );

  const add = async (files: readonly File[]) => {
    const added = await addFiles(files);
    if (!added.some((page) => !page.isArchived)) return;
    setQuery('');
    setAccess('all');
    showTab('active');
  };
  const chooseNew = async () => add(await chooseFiles('.html,.htm,.zip', true));
  const replace = async (page: RenderPage) => {
    const [file] = await chooseFiles('.html,.htm');
    if (file) await replaceWith(page, file);
  };
  const downloadAll = async () => {
    setIsPacking(true);
    await attempt(
      'The pages could not be downloaded',
      createRenderArchive(pages).then((archive) => downloadArchive(archive, 'render-pages')),
    );
    setIsPacking(false);
  };

  const isAbove = useDroppedFiles((files) => void add(files));
  useClipboard({
    onCopy: () => false,
    onPaste: (data) => {
      const text = data.getData('text/plain');
      if (data.files.length > 0) void add([...data.files]);
      else if (isWholePage(text)) void add([new File([text], '')]);
      else {
        toast({
          id: 'not-added',
          title: 'That is no HTML page',
          description:
            'It would have to begin with <!doctype html> or <html>. “Add page” takes any other HTML.',
        });
      }
      return true;
    },
  });
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.focus());
  useRecheck(() => void loadRenderPages().catch(() => {}));

  const addButton = (
    <Button variant="primary" icon={Plus} onClick={() => setDialog('add')}>
      Add page
    </Button>
  );
  const linkOf = pages.find(({ id }) => typeof dialog === 'object' && id === dialog?.linkOf);

  return (
    <main className="flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-panel pr-3 pl-2">
        {switcher}
        <div className="ml-auto">{addButton}</div>
        <IconButton
          icon={Ellipsis}
          label="More"
          onClick={({ currentTarget }) =>
            openMenu(currentTarget, [
              {
                label: isPacking ? 'Preparing…' : 'Download all pages',
                icon: Download,
                disabled: isPacking || pages.length === 0,
                onSelect: () => void downloadAll(),
              },
            ])
          }
        />
      </header>
      {selected.length > 0 ? (
        <SelectionBar label={plural(selected.length, 'page')} onClear={() => setSelection(NONE)}>
          <Button size="sm" icon={Copy} onClick={() => void copyLink(selected)}>
            {selected.length === 1 ? 'Copy link' : 'Copy links'}
          </Button>
          {selected.some(({ isPublic }) => !isPublic) && (
            <Button size="sm" icon={Globe} onClick={() => void setPublic(selected, true)}>
              Make public
            </Button>
          )}
          {selected.some(({ isPublic }) => isPublic) && (
            <Button size="sm" icon={GlobeLock} onClick={() => void setPublic(selected, false)}>
              Make private
            </Button>
          )}
          {selected.some(({ isArchived }) => !isArchived) && (
            <Button size="sm" icon={Archive} onClick={() => void setArchived(selected, true)}>
              Archive
            </Button>
          )}
          {selected.some(({ isArchived }) => isArchived) && (
            <Button
              size="sm"
              icon={ArchiveRestore}
              onClick={() => void setArchived(selected, false)}
            >
              Restore
            </Button>
          )}
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => void deletePages(selected)}
          >
            Delete…
          </Button>
        </SelectionBar>
      ) : (
        <div
          role="group"
          aria-label="Filters"
          className="flex h-11 shrink-0 items-center gap-3 px-3"
          onKeyDown={goToTable}
        >
          <Segmented
            label="Which pages"
            value={tab}
            options={[
              { value: 'active', label: `Active ${pages.length - archived}` },
              { value: 'archived', label: `Archived ${archived}` },
            ]}
            onValueChange={(next) => {
              setQuery('');
              showTab(next);
            }}
          />
          <Segmented
            label="Who can open them"
            value={access}
            options={[
              { value: 'all', label: 'All' },
              { value: 'public', label: 'Public' },
              { value: 'private', label: 'Private' },
            ]}
            onValueChange={setAccess}
          />
          <SearchInput
            ref={search}
            aria-label="Search all pages"
            placeholder="Search all pages"
            value={query}
            onValueChange={setQuery}
            className="w-64"
          />
          <span className="ml-auto text-xs whitespace-nowrap text-fg-faint">
            {plural(rows.length, 'page')}
          </span>
        </div>
      )}
      <Uploads />
      <DataTable<RenderPage>
        ref={table}
        label="Pages"
        rows={sortRows(rows, allColumns, layout.sorting)}
        columns={columns}
        layout={layout}
        onLayoutChange={(patch) => setLayout((current) => ({ ...current, ...patch }))}
        onReorder={setShown}
        onHide={(id) =>
          setShown(columns.flatMap((column) => (column.id === id ? [] : [column.id])))
        }
        onOpen={openPage}
        selection={selection}
        onSelectionChange={setSelection}
        getMenu={(page) =>
          pageMenu(page, {
            onRename: () => setRenamingId(page.id),
            onChangeLink: () => setDialog({ linkOf: page.id }),
            onReplace: () => void replace(page),
          })
        }
        onRowKey={(event, page) => {
          if (completesSequence(event.nativeEvent)) return;
          if (keyOf(event.nativeEvent) !== SHORTCUTS.tableRename.keys) return;
          event.preventDefault();
          setRenamingId(page.id);
        }}
        scrollKey={`render-${tab}`}
        empty={
          isSearching ? (
            <EmptyState
              icon={Globe}
              title={`No page matches “${query.trim()}”`}
              className="py-20"
            />
          ) : access !== 'all' ? (
            <EmptyState icon={Globe} title={`No ${access} pages here`} className="py-20" />
          ) : tab === 'archived' ? (
            <EmptyState
              icon={Archive}
              title="Nothing is archived"
              description="Archiving only tidies this list. Whoever can open a page still can."
              className="py-20"
            />
          ) : (
            <EmptyState
              icon={Globe}
              title={pages.length === 0 ? 'No pages yet' : 'No active pages'}
              description="Drop .html files here, or press Ctrl+V with the HTML copied. Only you can open a page, until you make it public."
              action={addButton}
              className="py-20"
            />
          )
        }
      />
      {dialog === 'add' && (
        <AddPageDialog
          onChooseFiles={() => void chooseNew()}
          onAdd={(files) => void add(files)}
          onClose={() => setDialog(null)}
        />
      )}
      {linkOf && <LinkDialog key={linkOf.id} page={linkOf} onClose={() => setDialog(null)} />}
      <SameLinkDialog />
      {isAbove && (
        <div className="pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-accent bg-accent-soft">
          <span className="rounded-md bg-raised px-4 py-2 text-lg font-semibold shadow-popup">
            Drop to add
          </span>
        </div>
      )}
    </main>
  );
}
