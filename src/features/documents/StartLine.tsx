import { useEditorState } from '@blocknote/react';
import { Ellipsis } from 'lucide-react';
import { Fragment, type Ref } from 'react';
import { useNavigate } from 'react-router';
import { selectTemplates, useEntities } from '@/data';
import { routes } from '@/navigation';
import { openMenu } from '@/shared/ui/overlays';
import type { DocumentEditor } from './editor-schema';
import { insertTemplate, isUntouched } from './insert-template';

/** As many as are read at a glance. The others are in the menu. */
const MAX_SHOWN = 5;

const BUTTON = 'min-w-0 truncate rounded px-1 hover:bg-hover hover:text-fg';

/** Something else to start with than the templates of texts, such as a whole article. */
export interface Starter {
  id: string;
  name: string;
  onStart: () => void;
}

/**
 * Offers the templates below the first line of an empty text. It takes no room of its own, so nothing moves when the
 * user begins to write and it disappears.
 */
export function StartLine({
  editor,
  starters,
  ref,
}: {
  editor: DocumentEditor;
  starters?: readonly Starter[] | undefined;
  ref: Ref<HTMLDivElement>;
}) {
  const navigate = useNavigate();
  const ofTexts = useEntities(selectTemplates)
    .filter(({ documentId }) => documentId !== null)
    .map((template) => ({
      id: template.id,
      name: template.name,
      onStart: () => void insertTemplate(editor, template),
    }));
  const templates = starters ?? ofTexts;
  const isShown = useEditorState({ editor, selector: () => isUntouched(editor), on: 'change' });
  if (!isShown || templates.length === 0) return null;

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Start with a template"
      className="doc-start flex items-center text-fg-faint"
    >
      <span className="mr-0.5 shrink-0">Start with:</span>
      {templates.slice(0, MAX_SHOWN).map((template, index) => (
        <Fragment key={template.id}>
          {index > 0 && <span aria-hidden>·</span>}
          <button type="button" className={BUTTON} onClick={template.onStart}>
            {template.name}
          </button>
        </Fragment>
      ))}
      {(!starters || starters.length > MAX_SHOWN) && (
        <button
          type="button"
          aria-label="More templates"
          title="More templates"
          className={BUTTON}
          onClick={(event) =>
            openMenu(event.currentTarget, [
              ...templates.slice(MAX_SHOWN).map((template) => ({
                label: template.name,
                onSelect: template.onStart,
              })),
              ...(starters
                ? []
                : [
                    {
                      label: 'Edit templates…',
                      onSelect: () => void navigate(routes.settings('templates')),
                    },
                  ]),
            ])
          }
        >
          <Ellipsis size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
