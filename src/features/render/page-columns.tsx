import { Copy, Globe, Lock } from 'lucide-react';
import type { RenderPage } from '@/contract';
import { cn } from '@/shared/lib/cn';
import { formatSize } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { CELL_TEXT, type DataTableColumn } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { Tag } from '@/shared/ui/Tag';
import { addressOf, changePage, copyLink, hrefOfPage } from './page-actions';

interface ColumnOptions {
  renamingId: string | null;
  onRenamed: () => void;
  /** A search finds pages in both tabs. */
  marksArchived: boolean;
}

const DATES = [
  { id: 'updated', field: 'updatedAt', header: 'Modified' },
  { id: 'created', field: 'createdAt', header: 'Created' },
] as const;

export const pageColumns = ({
  renamingId,
  onRenamed,
  marksArchived,
}: ColumnOptions): DataTableColumn<RenderPage>[] => [
  {
    id: 'title',
    header: 'Page',
    width: 300,
    grow: true,
    hideable: false,
    text: ({ title }) => title,
    compare: (a, b) => a.title.localeCompare(b.title),
    render: (page) =>
      page.id === renamingId ? (
        <InlineEdit
          label="Title of the page"
          value={page.title}
          required
          autoFocus
          onCommit={(title) => void changePage(page, { title })}
          onDone={onRenamed}
        />
      ) : (
        <>
          <a
            href={hrefOfPage(page)}
            target="_blank"
            rel="noopener noreferrer"
            title={page.title}
            onClick={(event) => event.stopPropagation()}
            className={cn(CELL_TEXT, 'font-medium hover:underline')}
          >
            {page.title}
          </a>
          {marksArchived && page.isArchived && <Tag tone="gray">Archived</Tag>}
        </>
      ),
  },
  {
    id: 'link',
    header: 'Link',
    width: 300,
    grow: true,
    hideable: false,
    compare: (a, b) => a.link.localeCompare(b.link),
    render: (page) => (
      <>
        <span title={addressOf(page)} className="truncate text-fg-muted">
          /{page.link}
        </span>
        <Button
          size="sm"
          variant="ghost"
          icon={Copy}
          aria-label={`Copy link of “${page.title}”`}
          onClick={(event) => {
            event.stopPropagation();
            void copyLink([page]);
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
    compare: (a, b) => Number(b.isPublic) - Number(a.isPublic),
    render: ({ isPublic }) => {
      const Icon = isPublic ? Globe : Lock;
      return (
        <span
          title={
            isPublic
              ? 'Everybody who has the link can open it'
              : 'Only you can open it, in HaoStudy'
          }
          className={cn('flex items-center gap-1.5', !isPublic && 'text-fg-muted')}
        >
          <Icon size={13} aria-hidden className="shrink-0" />
          {isPublic ? 'Public' : 'Private'}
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
    compare: (a, b) => a.size - b.size,
    render: ({ size }) => <span className="text-fg-muted">{formatSize(size)}</span>,
  },
  ...DATES.map(({ id, field, header }): DataTableColumn<RenderPage> => ({
    id,
    header,
    width: 96,
    descendingFirst: true,
    compare: (a, b) => a[field].localeCompare(b[field]),
    render: (page) => <RelativeTime at={page[field]} className="text-fg-muted" />,
  })),
];
