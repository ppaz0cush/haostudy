import { ChevronDown, ChevronRight, FilePlus2, Plus } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { useWiki } from '@/data';
import {
  ancestorsOf,
  articleTitle,
  articleTree,
  canMoveInto,
  isInTemplate,
  type Article,
  type Id,
} from '@/domain';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { moveArticleTo, renameArticle } from './article-actions';
import { articleMenu } from './article-menu';
import { createFromTemplate, createTemplateArticle, openNewArticle } from './template-actions';
import { setExpanded, useTree } from './wiki-view';

type Place = 'before' | 'inside' | 'after';
const DRAGGED = 'application/x-haostudy-article';

/** All articles in the sidebar, in the order of the user. */
export function ArticleTree() {
  const navigate = useNavigate();
  const articles = useWiki((state) => state.articles);
  const expanded = useTree((state) => state.expanded);
  const currentId = useMatch('/articles/:id')?.params.id ?? null;
  const [renaming, setRenaming] = useState<Id | null>(null);
  /** The browser only tells what is dragged when it is dropped. */
  const [dragged, setDragged] = useState<Id | null>(null);
  const [target, setTarget] = useState<{ id: Id; place: Place } | null>(null);
  const tree = articleTree(articles);

  // Whoever comes from somewhere else sees where he is. It can be folded again after that.
  const parentId = currentId && articles.get(currentId)?.parentId;
  useEffect(() => {
    if (!currentId || !parentId) return;
    for (const { id } of ancestorsOf(useWiki.getState().articles, currentId)) setExpanded(id, true);
  }, [currentId, parentId]);

  const drop = (over: Article, place: Place) => {
    if (!dragged || dragged === over.id) return;
    if (place === 'inside') return moveArticleTo(dragged, over.id);
    const parent = parentIn(tree, over);
    const siblings = (tree.get(parent) ?? []).filter(({ id }) => id !== dragged);
    const at = siblings.findIndex(({ id }) => id === over.id) + (place === 'after' ? 1 : 0);
    moveArticleTo(dragged, parent, siblings[at]?.id ?? null);
  };
  const canDrop = (over: Article, place: Place): boolean =>
    dragged !== null &&
    dragged !== over.id &&
    isInTemplate(articles, dragged) === isInTemplate(articles, over.id) &&
    canMoveInto(articles, dragged, place === 'inside' ? over.id : parentIn(tree, over));

  const renderRow = (article: Article, level: number) => {
    const { id } = article;
    const children = tree.get(id) ?? [];
    const isOpen = children.length > 0 && expanded.includes(id);
    const place = target?.id === id ? target.place : null;
    return (
      <li key={id}>
        <Row
          article={article}
          level={level}
          isCurrent={id === currentId}
          isDragged={dragged === id}
          place={place}
          isRenaming={renaming === id}
          onRenamed={() => setRenaming(null)}
          toggle={
            children.length > 0 && (
              <Toggle
                label={`Articles in ${articleTitle(article)}`}
                isOpen={isOpen}
                onToggle={() => setExpanded(id, !isOpen)}
              />
            )
          }
          onAdd={(anchor) => openNewArticle(anchor, navigate, id)}
          onUse={article.isTemplate ? () => void createFromTemplate(article, navigate) : undefined}
          onContextMenu={(event) => {
            event.preventDefault();
            const { clientX: x, clientY: y, currentTarget } = event;
            const anchor = x > 0 || y > 0 ? { x, y } : currentTarget;
            openMenu(
              anchor,
              articleMenu(article, {
                navigate,
                anchor,
                onRename: () => setRenaming(id),
                onDeleted: (ids) => {
                  if (currentId && ids.has(currentId)) void navigate(routes.articles);
                },
              }),
            );
          }}
          onDragStart={(event) => {
            event.dataTransfer.setData(DRAGGED, id);
            event.dataTransfer.effectAllowed = 'move';
            setDragged(id);
          }}
          onDragEnd={() => {
            setDragged(null);
            setTarget(null);
          }}
          onDragOver={(event) => {
            const next = placeAt(event, isOpen);
            if (!canDrop(article, next)) return setTarget(null);
            event.preventDefault();
            if (target?.id !== id || target.place !== next) setTarget({ id, place: next });
          }}
          onDrop={(event) => {
            event.preventDefault();
            drop(article, placeAt(event, isOpen));
            setDragged(null);
            setTarget(null);
          }}
        />
        {isOpen && <ul>{children.map((child) => renderRow(child, level + 1))}</ul>}
      </li>
    );
  };

  const top = tree.get(null) ?? [];
  const first = top.filter(({ isTemplate }) => !isTemplate);
  const templates = top.filter(({ isTemplate }) => isTemplate);
  return (
    <>
      <section aria-label="Articles" className="mt-2">
        <div className="flex h-7 items-center pr-0.5 pl-2 text-xs text-fg-faint">
          <span className="flex-1">Articles</span>
          <IconButton
            icon={Plus}
            size="sm"
            label="New article"
            onClick={(event) => openNewArticle(event.currentTarget, navigate)}
          />
        </div>
        {first.length > 0 ? (
          <ul>{first.map((article) => renderRow(article, 0))}</ul>
        ) : (
          <p className="px-2 py-1 text-fg-faint">Nothing here yet. “+” makes the first article.</p>
        )}
      </section>
      <section aria-label="Templates" className="mt-4">
        <div className="flex h-7 items-center pr-0.5 pl-2 text-xs text-fg-faint">
          <span className="flex-1">Templates</span>
          <IconButton
            icon={Plus}
            size="sm"
            label="New template"
            onClick={() => createTemplateArticle(navigate)}
          />
        </div>
        {templates.length > 0 ? (
          <ul>{templates.map((template) => renderRow(template, 0))}</ul>
        ) : (
          <p className="px-2 py-1 text-fg-faint">
            “Save as template…” in the menu of an article makes one.
          </p>
        )}
      </section>
    </>
  );
}

/** Where it is shown, which is the top for one whose parent is gone. */
const parentIn = (tree: ReturnType<typeof articleTree>, { id, parentId }: Article): Id | null =>
  parentId && tree.get(parentId)?.some((child) => child.id === id) ? parentId : null;

/** The upper third is before it, the lower one behind it. Below an open one comes its first part. */
function placeAt(event: DragEvent<HTMLElement>, isOpen: boolean): Place {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  const part = (event.clientY - top) / height;
  if (part < 1 / 3) return 'before';
  return part > 2 / 3 && !isOpen ? 'after' : 'inside';
}

interface RowProps {
  article: Article;
  level: number;
  isCurrent: boolean;
  isDragged: boolean;
  place: Place | null;
  isRenaming: boolean;
  onRenamed: () => void;
  toggle: ReactNode;
  onAdd: (anchor: Element) => void;
  /** For a template: makes an article of it. */
  onUse: (() => void) | undefined;
  onContextMenu: (event: MouseEvent) => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

/** So that a title keeps some room, however deep it is. */
const DEEPEST = 7;

function Row({
  article,
  level,
  isCurrent,
  isDragged,
  place,
  isRenaming,
  onRenamed,
  toggle,
  onAdd,
  onUse,
  ...events
}: RowProps) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isCurrent]);
  const title = articleTitle(article);
  return (
    <div
      ref={row}
      draggable={!isRenaming}
      {...events}
      style={{ paddingLeft: Math.min(level, DEEPEST) * 14 }}
      className={cn(
        'group relative flex h-7 shrink-0 items-center rounded-md pr-0.5 text-fg-muted hover:bg-hover hover:text-fg',
        isCurrent && 'bg-active font-medium text-fg',
        isDragged && 'opacity-50',
        place === 'inside' && 'ring-1 ring-accent ring-inset',
      )}
    >
      {place && place !== 'inside' && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute right-1 left-1 h-0.5 rounded-full bg-accent',
            place === 'before' ? '-top-px' : '-bottom-px',
          )}
        />
      )}
      {toggle || <span className="w-5.5 shrink-0" />}
      {isRenaming ? (
        <div className="min-w-0 flex-1 px-1">
          <InlineEdit
            label="Title"
            value={article.title}
            autoFocus
            onCommit={(next) => renameArticle(article.id, next)}
            onDone={onRenamed}
          />
        </div>
      ) : (
        <Link
          to={routes.article(article.id)}
          draggable={false}
          title={title}
          aria-current={isCurrent ? 'page' : undefined}
          className={cn(
            'flex h-full min-w-0 flex-1 items-center rounded-md',
            !article.title.trim() && 'text-fg-faint',
          )}
        >
          <span className="truncate">{title}</span>
        </Link>
      )}
      {onUse && (
        <IconButton
          icon={FilePlus2}
          size="sm"
          label={`New article from ${title}`}
          tabIndex={-1}
          onClick={onUse}
          className="opacity-0 group-hover:opacity-100"
        />
      )}
      <IconButton
        icon={Plus}
        size="sm"
        label={`New article in ${title}`}
        // The keyboard has the menu, and does not have to pass twice as many places.
        tabIndex={-1}
        onClick={(event) => onAdd(event.currentTarget)}
        className="opacity-0 group-hover:opacity-100"
      />
    </div>
  );
}

export function Toggle({
  label,
  isOpen,
  onToggle,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={isOpen}
      onClick={onToggle}
      className="flex size-5.5 shrink-0 items-center justify-center rounded-md text-fg-faint hover:bg-hover hover:text-fg"
    >
      <Chevron size={13} aria-hidden />
    </button>
  );
}
