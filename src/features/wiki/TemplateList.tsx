import { FilePlus2, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { useWiki } from '@/data';
import { articleTemplates, articleTitle } from '@/domain';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { renameArticle } from './article-actions';
import { articleMenu } from './article-menu';
import { createFromTemplate, createTemplateArticle } from './template-actions';

/** Whether the page shows a template, which is not among the wikis. */
export function useIsTemplateOpen(): boolean {
  const id = useMatch('/articles/:id')?.params.id;
  return useWiki(({ articles }) => Boolean(id && articles.get(id)?.isTemplate));
}

/** The templates in the sidebar. They are opened and written like any wiki. */
export function TemplateList() {
  const navigate = useNavigate();
  const templates = articleTemplates(useWiki((state) => state.articles));
  const currentId = useMatch('/articles/:id')?.params.id;
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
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
      {templates.length === 0 && (
        <p className="px-2 py-1 text-fg-faint">
          “Save as template…” in the menu of a wiki makes one.
        </p>
      )}
      <ul>
        {templates.map((template) => {
          const { id } = template;
          const title = articleTitle(template);
          return (
            <li
              key={id}
              onContextMenu={(event) => {
                event.preventDefault();
                const { clientX: x, clientY: y, currentTarget } = event;
                const anchor = x > 0 || y > 0 ? { x, y } : currentTarget;
                openMenu(
                  anchor,
                  articleMenu(template, {
                    navigate,
                    anchor,
                    onRename: () => setRenaming(id),
                    onDeleted: () => {
                      if (id === currentId) void navigate(routes.articles);
                    },
                  }),
                );
              }}
              className={cn(
                'group flex h-7 items-center rounded-md pr-0.5 pl-2 text-fg-muted hover:bg-hover hover:text-fg',
                id === currentId && 'bg-active font-medium text-fg',
              )}
            >
              {renaming === id ? (
                <InlineEdit
                  label="Title"
                  value={template.title}
                  autoFocus
                  onCommit={(next) => renameArticle(id, next)}
                  onDone={() => setRenaming(null)}
                />
              ) : (
                <Link
                  to={routes.article(id)}
                  title={title}
                  aria-current={id === currentId ? 'page' : undefined}
                  className="flex h-full min-w-0 flex-1 items-center rounded-md"
                >
                  <span className="truncate">{title}</span>
                </Link>
              )}
              <IconButton
                icon={FilePlus2}
                size="sm"
                label={`New wiki from ${title}`}
                // The keyboard has the menu, and does not have to pass twice as many places.
                tabIndex={-1}
                onClick={() => void createFromTemplate(template, navigate)}
                className="opacity-0 group-hover:opacity-100"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
