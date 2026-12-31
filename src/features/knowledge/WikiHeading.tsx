import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Fragment } from 'react';
import { Link, useNavigate } from 'react-router';
import { useEntities } from '@/data';
import type { Concept } from '@/domain';
import { useIsEditing } from '@/features/reading';
import { PLACES, subpageActions, SubpageTags } from '@/features/subpages';
import { routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import { ArchivedBanner } from '@/shared/ui/ArchivedBanner';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { ValueButton } from '@/shared/ui/Property';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { Tag } from '@/shared/ui/Tag';
import { conceptActions } from './concept-actions';
import { showConceptsWith } from './concept-table';

/** Where a wiki is: on the first of its pages. All of them are below the title. */
export function WikiPlace({ concept }: { concept: Concept }) {
  const navigate = useNavigate();
  const subpages = useEntities((state) => state.subpages);
  const first = concept.subpageIds.map((id) => subpages.get(id)).find(Boolean);
  const pages = [subpages.get(first?.parentId ?? ''), first].filter((page) => page !== undefined);
  return (
    <nav aria-label="Place" className="flex min-w-0 items-center gap-1 text-fg-muted">
      <IconButton
        icon={ArrowLeft}
        label="Back"
        shortcut={SHORTCUTS.pageBack.keys}
        onClick={() => void navigate(-1)}
      />
      <IconButton
        icon={ArrowRight}
        label="Forward"
        shortcut={SHORTCUTS.pageForward.keys}
        onClick={() => void navigate(1)}
      />
      <Link to={routes.knowledge} className="ml-1.5 shrink-0 hover:text-fg hover:underline">
        {PLACES.concepts.name}
      </Link>
      {pages.map((page) => (
        <Fragment key={page.id}>
          <span aria-hidden className="text-fg-faint">
            /
          </span>
          <Link
            to={routes.subpage(page)}
            className="min-w-0 truncate hover:text-fg hover:underline"
          >
            {page.name}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}

/** The title of a wiki with its tags, pages and dates below it. */
export function WikiHeading({ concept, isAlone }: { concept: Concept; isAlone: boolean }) {
  const { id, title, description, topicIds, subpageIds, createdAt, updatedAt } = concept;
  const isEditing = useIsEditing();
  const navigate = useNavigate();
  const topics = useEntities((state) => state.topics);
  return (
    <header>
      {concept.archivedAt && (
        <ArchivedBanner noun="wiki" onRestore={() => conceptActions.setArchived([id], false)} />
      )}
      <h1 className="text-2xl leading-8 font-semibold">
        {isEditing ? (
          <InlineEdit
            label="Title"
            value={title}
            wrap
            required
            onCommit={(next) => conceptActions.update([id], { title: next }, 'Rename wiki')}
          />
        ) : (
          title
        )}
      </h1>
      {!isAlone && (
        <>
          {description && <p className="mt-1 text-fg-muted">{description}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-faint">
            <span className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">
              {topicIds
                .flatMap((topicId) => topics.get(topicId) ?? [])
                .map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    title={`All wikis with ${topic.name}`}
                    onClick={() => {
                      showConceptsWith(topic.id);
                      void navigate(routes.knowledge);
                    }}
                    className="flex min-w-0 rounded hover:brightness-110"
                  >
                    <Tag tone={topic.color}>{topic.name}</Tag>
                  </button>
                ))}
              {isEditing && (
                <ValueButton
                  label="Tags"
                  onOpen={(anchor) => conceptActions.chooseTopics(anchor, [id])}
                  className="whitespace-nowrap text-fg-faint"
                >
                  {topicIds.length > 0 ? '+' : 'Add tags'}
                </ValueButton>
              )}
            </span>
            <span className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">
              <SubpageTags ids={subpageIds} linked />
              {isEditing && (
                <ValueButton
                  label="Pages"
                  onOpen={(anchor) => subpageActions.choose('concepts', anchor, [id])}
                  className="whitespace-nowrap text-fg-faint"
                >
                  {subpageIds.length > 0 ? '+' : 'Add to page'}
                </ValueButton>
              )}
            </span>
            <span>
              Modified <RelativeTime at={updatedAt} />
            </span>
            <span>
              Created <RelativeTime at={createdAt} />
            </span>
          </div>
        </>
      )}
    </header>
  );
}
