import { ArrowLeft, Ellipsis } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { transact } from '@/data';
import { updateTemplate, type Template } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import { routes } from '@/navigation';
import { IS_WIKI } from '@/shared/config/space';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { templateActions, templateMenu } from './template-actions';

/** For the address of a template that was just added: the cursor is in its text then. */
export const JUST_ADDED = 'just-added';

/** One template, written like any other text. Give it a `key` with its id. */
export function TemplateEditor({ template }: { template: Template }) {
  const { id, name, documentId } = template;
  const isNew = useLocation().state === JUST_ADDED;
  return (
    <section aria-label={`Template ${name}`}>
      <div className="mb-3 flex h-7 items-center justify-between">
        <Link
          to={routes.settings('templates')}
          className="-ml-1 flex items-center gap-1 rounded-md px-1 text-fg-muted hover:text-fg"
        >
          <ArrowLeft size={14} aria-hidden />
          All templates
        </Link>
        <IconButton
          icon={Ellipsis}
          label={`Actions for ${name}`}
          onClick={(event) => openMenu(event.currentTarget, templateMenu(template))}
        />
      </div>
      <InlineEdit
        label="Name of the template"
        value={name}
        required
        onCommit={(value) => templateActions.rename(id, value)}
        className="mb-3 max-h-[calc(5lh+0.5rem+1px)] border-b border-line pb-2 text-xl font-semibold"
      />
      <EditableDocument
        ownerId={id}
        documentId={documentId}
        onCreate={(textId) =>
          transact({ label: 'Write template', undoable: false }, (tx) =>
            updateTemplate(tx, id, { documentId: textId }),
          )
        }
        onOpenHistory={() => {
          if (!IS_WIKI) openHistory({ collection: 'templates', id });
        }}
        placeholder="Write the headings you want to start with, or press “/” for headings and lists"
        autoFocus={isNew}
        isLast
      />
    </section>
  );
}
