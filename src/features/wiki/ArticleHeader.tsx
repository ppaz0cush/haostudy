import { ArrowLeft, ArrowRight, Ellipsis, LayoutTemplate, Workflow } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useWiki } from '@/data';
import { ancestorsOf, articleTitle, isInTemplate, type Article, type Diagram } from '@/domain';
import { routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { isJustCreated, noteTitleBegun, renameArticle } from './article-actions';
import { articleMenu } from './article-menu';
import { ArticleTags } from './ArticleTags';
import { Modes } from './Modes';
import { createFromTemplate } from './template-actions';
import { useIsEditing } from './wiki-view';

const LAYOUTS = [
  { value: 'outline', label: 'Outline' },
  { value: 'notes', label: 'Full notes' },
] as const;

interface ArticleHeaderProps {
  article: Article;
  layout: 'outline' | 'notes';
  /** Diagrams that no place in the text shows. */
  hidden: readonly Diagram[];
  onLayout: (layout: 'outline' | 'notes') => void;
  onSwitchAlone: () => void;
}

/** Where the article is, and what can be done with it. */
export function ArticleHeader({
  article,
  layout,
  hidden,
  onLayout,
  onSwitchAlone,
}: ArticleHeaderProps) {
  const navigate = useNavigate();
  const articles = useWiki((state) => state.articles);
  const { id } = article;
  const isTemplate = isInTemplate(articles, id);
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
          {isTemplate ? (
            <span className="ml-1.5 flex shrink-0 items-center gap-1.5 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
              <LayoutTemplate size={13} aria-hidden /> Template
            </span>
          ) : (
            <Link to={routes.articles} className="ml-1.5 shrink-0 hover:text-fg hover:underline">
              Wiki
            </Link>
          )}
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
          {article.isTemplate && (
            <Button onClick={() => void createFromTemplate(article, navigate)}>Use template</Button>
          )}
          <Segmented label="Layout" value={layout} options={LAYOUTS} onValueChange={onLayout} />
          <span aria-hidden className="mx-1 h-4 w-px bg-line" />
          <Modes onSwitchAlone={onSwitchAlone} />
          <IconButton
            icon={Ellipsis}
            label="Article actions"
            onClick={({ currentTarget: anchor }) =>
              openMenu(anchor, [
                ...(hidden.length > 0
                  ? [
                      {
                        type: 'submenu' as const,
                        label: 'Diagrams not in the text',
                        icon: Workflow,
                        items: hidden.map((diagram) => ({
                          label: diagram.name,
                          onSelect: () =>
                            void navigate(routes.article(id, { diagramId: diagram.id })),
                        })),
                      },
                      { type: 'separator' as const },
                    ]
                  : []),
                ...articleMenu(article, {
                  navigate,
                  anchor,
                  onDeleted: () => void navigate(routes.articles),
                }),
              ])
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
  const isEditing = useIsEditing();
  const [startsHere] = useState(() => isJustCreated(id));
  useEffect(() => noteTitleBegun(), []);
  return (
    <header className="mb-3">
      <h1 className="text-2xl leading-8 font-semibold">
        {isEditing ? (
          <InlineEdit
            label="Title"
            value={title}
            placeholder="Untitled"
            wrap
            autoFocus={startsHere}
            onCommit={(next) => renameArticle(id, next)}
          />
        ) : (
          articleTitle(article)
        )}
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
