import { useId, useState, type SubmitEvent } from 'react';
import { copyContent, copyText, saveDocument, transact, useDocument } from '@/data';
import { createId, createTemplate, headingsOf, type DocBlock, type Id } from '@/domain';
import { withOwnDiagrams } from '@/features/documents';
import { routes } from '@/navigation';
import { textIn } from '@/shared/lib/form-text';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { LineInput } from '@/shared/ui/Input';
import { toast } from '@/shared/ui/toast';

interface SaveAsTemplateProps {
  /** A text, or what was selected in one. */
  source: Id | readonly DocBlock[];
  navigate: (path: string) => void;
  onDone: () => void;
}

/** Asks for the name of a template that is made of a text. The text itself stays as it is. */
export function SaveAsTemplate({ source, navigate, onDone }: SaveAsTemplateProps) {
  const text = useDocument(typeof source === 'string' ? source : null);
  const checkboxId = useId();
  const [onlyHeadings, setOnlyHeadings] = useState(false);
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
        autoFocus
        className="w-full"
      />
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
  source: Id | readonly DocBlock[],
  name: string,
  onlyHeadings: boolean,
  navigate: (path: string) => void,
): Promise<void> {
  try {
    const copy =
      typeof source === 'string'
        ? await copyText(source, onlyHeadings ? headingsOf : undefined)
        : await copyContent(source);
    const templateId = createId('tpl');
    const blocks = [...(await withOwnDiagrams(copy, templateId))];
    const documentId = createId('doc');
    saveDocument(documentId, blocks);
    const { id } = transact({ label: 'Save as template' }, (tx) =>
      createTemplate(tx, { id: templateId, name, documentId }),
    );
    toast({
      title: `Saved the template “${name}”`,
      action: { label: 'Open', onClick: () => navigate(routes.template(id)) },
    });
  } catch (error) {
    toast({ title: `“${name}” could not be saved`, description: reasonOf(error) });
  }
}
