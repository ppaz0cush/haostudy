import { Copy, Download, Ellipsis, Globe, GlobeLock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ListedConcept, RenderPage } from '@/contract';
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
import { isPage, isPublic, linkOf, titleOf, type Item } from './items';
import { LinkDialog } from './LinkDialog';
import {
  attempt,
  copyLink,
  deletePages,
  itemMenu,
  makePrivate,
  makePublic,
  openItem,
} from './page-actions';
import { pageColumns } from './page-columns';
import { isWholePage } from './read-pages';
import { SameLinkDialog } from './SameLinkDialog';
import { Uploads } from './Uploads';
import { useDroppedFiles } from './use-dropped-files';

const NEWEST_FIRST: TableLayout = {
  sorting: [{ id: 'added', desc: true }],
  columnWidths: {},
};
const NONE: ReadonlySet<string> = new Set();

/** The address says what is shown, so that reloading and going back work. */
const TABS = ['all', 'public', 'private'] as const;
type Tab = (typeof TABS)[number];
const tabInAddress = (): Tab => TABS.find((tab) => window.location.hash === `#${tab}`) ?? 'all';
function showTab(tab: Tab): void {
  if (tab !== tabInAddress()) window.location.hash = tab;
}
function onTabChange(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

interface PageListProps {
  pages: readonly RenderPage[];
  /** Those that he has shared. */
  concepts: readonly ListedConcept[];
  /** Leads to the other places of the app. */
  switcher: ReactNode;
}

/** Everything that Render shows: all pages and shared concepts, and what can be done with them. */
export function PageList({ pages, concepts, switcher }: PageListProps) {
  const tab = useSyncExternalStore(onTabChange, tabInAddress);
  const [query, setQuery] = useState('');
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
  const items: readonly Item[] = [...concepts, ...pages];
  const rows = items.filter(
    (item) =>
      (tab === 'all' || isPublic(item) === (tab === 'public')) &&
      (!isSearching || containsWords(`${titleOf(item)} ${linkOf(item)}`, words)),
  );
  const selected = rows.filter(({ id }) => selection.has(id));
  const selectedPrivate = selected.filter(isPage).filter((page) => !page.isPublic);
  const publicCount = items.filter(isPublic).length;
  const allColumns = useMemo(
    () => pageColumns({ renamingId, onRenamed: () => setRenamingId(null) }),
    [renamingId],
  );
  const columns = useMemo(
    () => shown?.flatMap((id) => allColumns.find((column) => column.id === id) ?? []) ?? allColumns,
    [shown, allColumns],
  );

  const add = async (files: readonly File[]) => {
    const added = await addFiles(files);
    if (added.length === 0) return;
    setQuery('');
    showTab('all');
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
  const moving = pages.find(({ id }) => typeof dialog === 'object' && id === dialog?.linkOf);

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
                label: isPacking ? 'Preparing…' : 'Download all HTML pages',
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
          {selectedPrivate.length > 0 && (
            <Button size="sm" icon={Globe} onClick={() => void makePublic(selectedPrivate)}>
              Make public
            </Button>
          )}
          {selected.some(isPublic) && (
            <Button
              size="sm"
              icon={GlobeLock}
              onClick={() => void makePrivate(selected.filter(isPublic))}
            >
              Make private
            </Button>
          )}
          {/* A concept is deleted in its workspace, where there is a trash. */}
          {selected.every(isPage) && (
            <Button
              size="sm"
              variant="danger"
              icon={Trash2}
              onClick={() => void deletePages(selected)}
            >
              Delete…
            </Button>
          )}
        </SelectionBar>
      ) : (
        <div
          role="group"
          aria-label="Filters"
          className="flex h-11 shrink-0 items-center gap-3 px-3"
          onKeyDown={goToTable}
        >
          <Segmented
            label="Who can open them"
            value={tab}
            options={[
              { value: 'all', label: `All ${items.length}` },
              { value: 'public', label: `Public ${publicCount}` },
              { value: 'private', label: `Private ${items.length - publicCount}` },
            ]}
            onValueChange={showTab}
          />
          <SearchInput
            ref={search}
            aria-label="Search pages"
            placeholder="Search pages"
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
      <DataTable<Item>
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
        onOpen={openItem}
        selection={selection}
        onSelectionChange={setSelection}
        getMenu={(item) =>
          itemMenu(item, {
            onRename: () => setRenamingId(item.id),
            onChangeLink: () => setDialog({ linkOf: item.id }),
            onReplace: (page) => void replace(page),
          })
        }
        onRowKey={(event, item) => {
          if (completesSequence(event.nativeEvent) || !isPage(item)) return;
          if (keyOf(event.nativeEvent) !== SHORTCUTS.tableRename.keys) return;
          event.preventDefault();
          setRenamingId(item.id);
        }}
        scrollKey={`render-${tab}`}
        empty={
          isSearching ? (
            <EmptyState
              icon={Globe}
              title={`No page matches “${query.trim()}”`}
              className="py-20"
            />
          ) : tab === 'public' ? (
            <EmptyState
              icon={Globe}
              title="Nothing is public"
              description="Every page that you make public is here, and every concept that you share."
              className="py-20"
            />
          ) : tab === 'private' && items.length > 0 ? (
            <EmptyState icon={Globe} title="No private pages" className="py-20" />
          ) : (
            <EmptyState
              icon={Globe}
              title="No pages yet"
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
      {moving && <LinkDialog key={moving.id} page={moving} onClose={() => setDialog(null)} />}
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
