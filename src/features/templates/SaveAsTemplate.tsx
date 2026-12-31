import { useId, useState, type SubmitEvent } from 'react';
import { copyContent, copyText, saveDocument, transact, useDocument } from '@/data';
import { createId, createTemplate, headingsOf, type DocBlock, type Id } from '@/domain';
import { routes } from '@/navigation';
import { TOPIC_WORDS } from '@/shared/config/space';
import { textIn } from '@/shared/lib/form-text';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { LineInput } from '@/shared/ui/Input';
import { toast } from '@/shared/ui/toast';

/** What a template is made of: all of a concept or answer, or some blocks of its text. */
export type TemplateSource =
  | { title: string; documentId: Id | null; topicIds: readonly Id[] }
  | { blocks: readonly DocBlock[] };

interface SaveAsTemplateProps {
  source: TemplateSource;
  navigate: (path: string) => void;
  onDone: () => void;
}

/** Asks for the name of a template that is made of a text. The text itself stays as it is. */
export function SaveAsTemplate({ source, navigate, onDone }: SaveAsTemplateProps) {
  const text = useDocument('blocks' in source ? null : source.documentId);
  const checkboxId = useId();
  const [onlyHeadings, setOnlyHeadings] = useState(false);
  const isWhole = 'title' in source;
  const hasHeadings = text.status === 'ready' && headingsOf(text.value.blocks).length > 0;

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = textIn(event.currentTarget, 'name');
    if (!name) return;
    onDone();
    void save(source, name, onlyHeadings, navigate);
  };
  return (
    <form className="w-68 p-2" onSubmit={submit}>
      <LineInput
        name="name"
        aria-label="Name of the template"
        placeholder="Name of the template"
        defaultValue={isWhole ? source.title : ''}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        className="w-full"
      />
      {isWhole && (
        <p className="mt-2 px-0.5 text-xs text-fg-faint">
          {onlyHeadings
            ? `The headings and ${TOPIC_WORDS.many}, without texts and diagrams.`
            : `The whole text, with its diagrams, and the ${TOPIC_WORDS.many}.`}
        </p>
      )}
      <div className="mt-2 flex h-7 items-center justify-between">
        {hasHeadings && (
          <span className="flex items-center gap-2">
            <Checkbox
              id={checkboxId}
              label="Only the headings"
              checked={onlyHeadings}
              onCheckedChange={setOnlyHeadings}
            />
            <label htmlFor={checkboxId}>Only the headings</label>
          </span>
        )}
        <Button type="submit" variant="primary" className="ml-auto">
          Save
        </Button>
      </div>
    </form>
  );
}

async function save(
  source: TemplateSource,
  name: string,
  onlyHeadings: boolean,
  navigate: (path: string) => void,
): Promise<void> {
  try {
    const isPart = 'blocks' in source;
    const blocks = isPart
      ? await copyContent(source.blocks)
      : source.documentId
        ? await copyText(source.documentId, onlyHeadings ? headingsOf : undefined)
        : [];
    const documentId = createId('doc');
    saveDocument(documentId, blocks);
    const topicIds = isPart ? [] : source.topicIds;
    const { id } = transact({ label: 'Save as template' }, (tx) =>
      createTemplate(tx, { name, documentId, topicIds }),
    );
    toast({
      title: `Saved the template “${name}”`,
      action: { label: 'Open', onClick: () => navigate(routes.template(id)) },
    });
  } catch (error) {
    toast({ title: `“${name}” could not be saved`, description: reasonOf(error) });
  }
}
