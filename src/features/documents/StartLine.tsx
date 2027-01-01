import { useEditorState } from '@blocknote/react';
import { Ellipsis } from 'lucide-react';
import { Fragment, type Ref } from 'react';
import { useEntities } from '@/data';
import type { Id, Tx } from '@/domain';
import { openMenu } from '@/shared/ui/overlays';
import type { DocumentEditor } from './editor-schema';
import { insertTemplate, isUntouched } from './insert-template';
import { selectStartingTexts, type StartingText } from './starting-texts';
import type { TextSteps } from './text-steps';

/** As many as are read at a glance. The others are in the menu. */
const MAX_SHOWN = 5;

const BUTTON = 'min-w-0 truncate rounded px-1 hover:bg-hover hover:text-fg';

/**
 * Offers the templates below the first line of an empty text. It takes no room of its own, so nothing moves when the
 * user begins to write and it disappears.
 */
export function StartLine({
  editor,
  steps,
  pageOf,
  onStart,
  ref,
}: {
  editor: DocumentEditor;
  steps: TextSteps;
  pageOf: Id;
  onStart?: ((tx: Tx, template: StartingText) => void) | undefined;
  ref: Ref<HTMLDivElement>;
}) {
  const templates = useEntities(selectStartingTexts)
    .filter(({ documentId }) => documentId !== null)
    .map((template) => ({
      id: template.id,
      name: template.name,
      onStart: () =>
        void insertTemplate(editor, template, {
          steps,
          pageOf,
          also: (tx) => onStart?.(tx, template),
        }),
    }));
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
      {templates.length > MAX_SHOWN && (
        <button
          type="button"
          aria-label="More templates"
          title="More templates"
          className={BUTTON}
          onClick={(event) =>
            openMenu(
              event.currentTarget,
              templates.slice(MAX_SHOWN).map((template) => ({
                label: template.name,
                onSelect: template.onStart,
              })),
            )
          }
        >
          <Ellipsis size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}
