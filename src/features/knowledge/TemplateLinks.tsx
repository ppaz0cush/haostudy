import { FilePlus2, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { selectTemplates, useEntities } from '@/data';
import { JUST_ADDED, templateActions, templateMenu } from '@/features/templates';
import { openInNewTab, routes, usePeek } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { openNewConcept } from './new-concept';

/** The templates in the sidebar of the Wiki. */
export function TemplateLinks() {
  const navigate = useNavigate();
  const { open } = usePeek();
  const templates = useEntities(selectTemplates);
  const currentId = useMatch('/templates/:id')?.params.id;
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <section aria-label="Templates" className="mt-4">
      <div className="flex h-7 items-center pr-0.5 pl-2 text-xs text-fg-faint">
        <span className="flex-1">Templates</span>
        <IconButton
          icon={Plus}
          size="sm"
          label="New template"
          onClick={(event) =>
            templateActions.add(
              event.currentTarget,
              (id) => void navigate(routes.template(id), { state: JUST_ADDED }),
            )
          }
        />
      </div>
      {templates.length === 0 && (
        <p className="px-2 py-1 text-fg-faint">
          “Save as template…” in the menu of a wiki makes one.
        </p>
      )}
      <ul>
        {templates.map((template) => {
          const { id, name } = template;
          return (
            <li
              key={id}
              onContextMenu={(event) => {
                event.preventDefault();
                const { clientX: x, clientY: y, currentTarget } = event;
                openMenu(x > 0 || y > 0 ? { x, y } : currentTarget, [
                  openInNewTab(routes.template(id)),
                  { label: 'Rename', onSelect: () => setRenaming(id) },
                  ...templateMenu(template, () => {
                    if (id === currentId) void navigate(routes.knowledge);
                  }),
                ]);
              }}
              className={cn(
                'group flex h-7 items-center rounded-md pr-0.5 pl-2 text-fg-muted hover:bg-hover hover:text-fg',
                id === currentId && 'bg-active font-medium text-fg',
              )}
            >
              {renaming === id ? (
                <InlineEdit
                  label="Name of the template"
                  value={name}
                  required
                  autoFocus
                  onCommit={(next) => templateActions.rename(id, next)}
                  onDone={() => setRenaming(null)}
                />
              ) : (
                <Link
                  to={routes.template(id)}
                  title={name}
                  aria-current={id === currentId ? 'page' : undefined}
                  className="flex h-full min-w-0 flex-1 items-center rounded-md"
                >
                  <span className="truncate">{name}</span>
                </Link>
              )}
              <IconButton
                icon={FilePlus2}
                size="sm"
                label={`New wiki from ${name}`}
                // The keyboard has the menu, and does not have to pass twice as many places.
                tabIndex={-1}
                onClick={() =>
                  openNewConcept({
                    template,
                    open: (conceptId) => open({ type: 'concept', id: conceptId }),
                  })
                }
                className="opacity-0 group-hover:opacity-100"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
