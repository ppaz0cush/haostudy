import {
  CircleDot,
  File,
  Frame,
  FileText,
  Folder,
  Gauge,
  Hash,
  Lightbulb,
  MessageCircleQuestion,
  PenTool,
  SlidersHorizontal,
  Spline,
  Table2,
  Timer,
  Trash2,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { readOwnerless, readTrash, useEntities, type TrashEntry } from '@/data';
import { routes } from '@/navigation';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { usePages } from '@/shared/hooks/use-pages';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { PageHeader } from '@/shared/ui/PageHeader';
import { describeEntry, entryTitle } from './describe-entry';
import { trashActions } from './trash-actions';
import { TrashRow } from './TrashRow';

const ICONS: Partial<Record<TrashEntry['items'][number]['table'], LucideIcon>> = {
  concepts: Lightbulb,
  questions: MessageCircleQuestion,
  attempts: Timer,
  boards: Workflow,
  boardFrames: Frame,
  topics: Hash,
  subpages: File,
  relationships: Spline,
  relationshipTypes: Spline,
  savedViews: Table2,
  fields: SlidersHorizontal,
  choices: CircleDot,
  folders: Folder,
  tableViews: Table2,
  practiceResults: Gauge,
};

/** Everything that was deleted, latest first, with a way back. */
export function TrashPage() {
  useDocumentTitle('Trash');
  // Whatever is deleted or restored, here or on another computer, changes the entities.
  const entities = useEntities();
  const trash = usePages(entities, (before: readonly Awaited<ReturnType<typeof readTrash>>[]) =>
    readTrash(before.at(-1)?.next ?? undefined),
  );
  const ownerless = useLoaded(entities, readOwnerless);
  const [first] = trash.pages;

  // Deleting for good does not change any entity.
  const andReload = async (action: Promise<void>) => {
    await action;
    trash.reload();
    ownerless.reload();
  };

  if (!first) {
    return (
      <>
        <PageHeader title="Trash" />
        {trash.problem ? (
          <LoadProblem reason={trash.problem} onRetry={trash.reload} />
        ) : (
          <Loading />
        )}
      </>
    );
  }
  const { revision, total } = first;
  const lost = ownerless.value ?? { items: [], total: 0 };
  const count = total + lost.total;
  return (
    <>
      <PageHeader
        title="Trash"
        meta={count > 0 && plural(count, 'entry', 'entries')}
        actions={
          count > 0 && (
            <Button
              icon={Trash2}
              onClick={() => void andReload(trashActions.empty(count, revision))}
            >
              Empty trash…
            </Button>
          )
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        <div className="mx-auto w-full max-w-220 px-6 pt-5 pb-20">
          <p className="text-fg-muted">
            What you delete stays here until you delete it for good. Earlier texts of something that
            still exists are in its menu under “Version history…”, and data that was replaced as a
            whole is in{' '}
            <Link to={routes.settings('data')} className="text-accent hover:underline">
              Data and backup
            </Link>
            .
          </p>
          {lost.items.length > 0 && (
            <section aria-labelledby="ownerless" className="mt-6">
              <h2 id="ownerless" className="text-base font-semibold">
                Texts and drawings without an owner
              </h2>
              <p className="mt-0.5 text-fg-muted">
                {HAS_QUESTIONS
                  ? 'They belong to no concept and no question,'
                  : 'They belong to no concept,'}{' '}
                for example a drawing that was removed from its text. Restoring gives them a place
                again.
              </p>
              <ul className="mt-1">
                {lost.items.map((content) => (
                  <TrashRow
                    key={content.id}
                    icon={content.table === 'documents' ? FileText : PenTool}
                    title={content.table === 'documents' ? 'Text' : 'Drawing'}
                    description={content.excerpt || 'Without words'}
                    verb="Written"
                    at={content.writtenAt}
                    actor={content.writtenBy}
                    onRestore={() => andReload(trashActions.adopt(content))}
                    onDelete={() => andReload(trashActions.removeContent(content, revision))}
                  />
                ))}
              </ul>
              {lost.total > lost.items.length && (
                <p className="mt-2 text-fg-faint">
                  These are the latest of {lost.total.toLocaleString('en')}.
                </p>
              )}
              {total > 0 && <h2 className="mt-6 text-base font-semibold">Deleted</h2>}
            </section>
          )}
          {ownerless.problem && (
            <p className="mt-4 text-danger">
              It could not be checked whether there are texts without an owner. {ownerless.problem}
            </p>
          )}
          {count === 0 ? (
            ownerless.value && (
              <EmptyState icon={Trash2} title="The trash is empty" className="pt-20" />
            )
          ) : (
            <ul aria-label="Deleted" className="mt-3">
              {trash.pages.flatMap(({ entries }) =>
                entries.map((entry) => (
                  <TrashRow
                    key={entry.step}
                    icon={ICONS[entry.items[0]?.table ?? 'concepts'] ?? Trash2}
                    title={entryTitle(entry)}
                    description={describeEntry(entry)}
                    verb="Deleted"
                    at={entry.at}
                    actor={entry.actor}
                    onRestore={() => andReload(trashActions.restore(entry))}
                    onDelete={() => andReload(trashActions.remove(entry, revision))}
                  />
                )),
              )}
            </ul>
          )}
          {trash.problem && (
            <p className="mt-4 text-danger">Not everything could be loaded. {trash.problem}</p>
          )}
          {trash.hasMore && (
            <Button className="mt-4" disabled={trash.isLoading} onClick={trash.showMore}>
              Show more
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
