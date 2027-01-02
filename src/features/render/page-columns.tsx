import { Copy, Globe, Lock } from 'lucide-react';
import { SPACE_NAMES } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { formatSize } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { CELL_TEXT, type DataTableColumn } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { addedAt, isConcept, isPage, isPublic, linkOf, sizeOf, titleOf, type Item } from './items';
import { addressOfItem, changePage, copyLink, hrefOfItem } from './page-actions';

interface ColumnOptions {
  renamingId: string | null;
  onRenamed: () => void;
}

const DATES: { id: string; header: string; read: (item: Item) => string }[] = [
  { id: 'updated', header: 'Modified', read: ({ updatedAt }) => updatedAt },
  { id: 'added', header: 'Added', read: addedAt },
];
const kindOf = (item: Item): string =>
  isConcept(item) ? `Concept ${SPACE_NAMES[item.workspace]}` : 'HTML page';

export const pageColumns = ({ renamingId, onRenamed }: ColumnOptions): DataTableColumn<Item>[] => [
  {
    id: 'title',
    header: 'Page',
    width: 270,
    grow: true,
    hideable: false,
    text: titleOf,
    compare: (a, b) => titleOf(a).localeCompare(titleOf(b)),
    render: (item) =>
      item.id === renamingId && isPage(item) ? (
        <InlineEdit
          label="Title of the page"
          value={item.title}
          required
          autoFocus
          onCommit={(title) => void changePage(item, { title })}
          onDone={onRenamed}
        />
      ) : (
        <a
          href={hrefOfItem(item)}
          target="_blank"
          rel="noopener noreferrer"
          title={titleOf(item)}
          onClick={(event) => event.stopPropagation()}
          className={cn(CELL_TEXT, 'font-medium hover:underline')}
        >
          {titleOf(item)}
        </a>
      ),
  },
  {
    id: 'kind',
    header: 'Kind',
    width: 112,
    compare: (a, b) => kindOf(a).localeCompare(kindOf(b)),
    render: (item) =>
      isConcept(item) ? (
        <span className="truncate">
          Concept <span className="text-fg-muted">{SPACE_NAMES[item.workspace]}</span>
        </span>
      ) : (
        <span className="truncate text-fg-muted">HTML page</span>
      ),
  },
  {
    id: 'link',
    header: 'Link',
    width: 216,
    grow: true,
    hideable: false,
    compare: (a, b) => linkOf(a).localeCompare(linkOf(b)),
    render: (item) => (
      <>
        <span title={addressOfItem(item)} className="truncate text-fg-muted">
          /{linkOf(item)}
        </span>
        <Button
          size="sm"
          variant="ghost"
          icon={Copy}
          aria-label={`Copy link of “${titleOf(item)}”`}
          onClick={(event) => {
            event.stopPropagation();
            void copyLink([item]);
          }}
          className="ml-auto"
        >
          Copy link
        </Button>
      </>
    ),
  },
  {
    id: 'access',
    header: 'Access',
    width: 88,
    compare: (a, b) => Number(isPublic(b)) - Number(isPublic(a)),
    render: (item) => {
      const isOpen = isPublic(item);
      const Icon = isOpen ? Globe : Lock;
      return (
        <span
          title={
            isOpen ? 'Everybody who has the link can open it' : 'Only you can open it, in HaoStudy'
          }
          className={cn('flex items-center gap-1.5', !isOpen && 'text-fg-muted')}
        >
          <Icon size={13} aria-hidden className="shrink-0" />
          {isOpen ? 'Public' : 'Private'}
        </span>
      );
    },
  },
  {
    id: 'size',
    header: 'Size',
    width: 80,
    align: 'end',
    descendingFirst: true,
    compare: (a, b) => sizeOf(a) - sizeOf(b),
    render: (item) =>
      isPage(item) && <span className="text-fg-muted">{formatSize(item.size)}</span>,
  },
  ...DATES.map(({ id, header, read }): DataTableColumn<Item> => ({
    id,
    header,
    width: 96,
    descendingFirst: true,
    compare: (a, b) => read(a).localeCompare(read(b)),
    render: (item) => <RelativeTime at={read(item)} className="text-fg-muted" />,
  })),
];
