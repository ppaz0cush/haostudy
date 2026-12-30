import { ArrowLeft, ArrowRight, Ellipsis, ScanText } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useWiki } from '@/data';
import { ancestorsOf, articleTitle, type Article } from '@/domain';
import { createDiagram } from '@/features/documents';
import { routes } from '@/navigation';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { articleMenu, isJustCreated, noteTitleBegun, renameArticle } from './article-actions';
import { ArticleTags } from './ArticleTags';
import { toggleOnlySection } from './wiki-view';

/** Where the article is, and what can be done with it. */
export function ArticleHeader({ article }: { article: Article }) {
  const navigate = useNavigate();
  const articles = useWiki((state) => state.articles);
  const { id } = article;
  return (
    <PageHeader
      title={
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
          <Link to={routes.articles} className="ml-1.5 shrink-0 hover:text-fg hover:underline">
            Wiki
          </Link>
          {ancestorsOf(articles, id).map((above) => (
            <Fragment key={above.id}>
              <span aria-hidden className="text-fg-faint">
                /
              </span>
              <Link
                to={routes.article(above.id)}
                className="min-w-0 truncate hover:text-fg hover:underline"
              >
                {articleTitle(above)}
              </Link>
            </Fragment>
          ))}
        </nav>
      }
      actions={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              const { id: diagramId } = createDiagram(id);
              void navigate(routes.article(id, { diagramId }));
            }}
          >
            Add diagram
          </Button>
          <Button
            variant="ghost"
            icon={ScanText}
            title={formatShortcut(SHORTCUTS.onlySection.keys)}
            onClick={toggleOnlySection}
          >
            Only this section
          </Button>
          <IconButton
            icon={Ellipsis}
            label="Article actions"
            onClick={({ currentTarget: anchor }) =>
              openMenu(
                anchor,
                articleMenu(article, {
                  navigate,
                  anchor,
                  onDeleted: () => void navigate(routes.articles),
                }),
              )
            }
          />
        </>
      }
    />
  );
}

/** The title with the tags and dates below it. */
export function ArticleTitle({ article, isAlone }: { article: Article; isAlone: boolean }) {
  const { id, title, createdAt, updatedAt } = article;
  const [startsHere] = useState(() => isJustCreated(id));
  useEffect(() => noteTitleBegun(), []);
  return (
    <header className="mb-3">
      <h1 className="text-2xl leading-8 font-semibold">
        <InlineEdit
          label="Title"
          value={title}
          placeholder="Untitled"
          wrap
          autoFocus={startsHere}
          onCommit={(next) => renameArticle(id, next)}
        />
      </h1>
      {!isAlone && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-faint">
          <ArticleTags id={id} />
          <span>
            Modified <RelativeTime at={updatedAt} />
          </span>
          <span>
            Created <RelativeTime at={createdAt} />
          </span>
        </div>
      )}
    </header>
  );
}
