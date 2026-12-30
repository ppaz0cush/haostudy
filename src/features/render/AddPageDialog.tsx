import { FileUp } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Textarea } from '@/shared/ui/Input';

interface AddPageDialogProps {
  onChooseFiles: () => void;
  onAdd: (files: readonly File[]) => void;
  onClose: () => void;
}

/** For whoever does not know yet that files can be dropped and HTML can be pasted into the list. */
export function AddPageDialog({ onChooseFiles, onAdd, onClose }: AddPageDialogProps) {
  const id = useId();
  const [html, setHtml] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!html.trim()) return;
    onClose();
    onAdd([new File([html], '')]);
  };
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Add page"
      description="Everybody who has its link can open it at once, without a password. You can also drop files into the list, or press Ctrl+V there."
      className="w-[min(36rem,calc(100vw-2rem))]"
    >
      <form
        onSubmit={submit}
        className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-4"
      >
        <Button
          icon={FileUp}
          autoFocus
          onClick={() => {
            onClose();
            onChooseFiles();
          }}
          className="self-start"
        >
          Choose files…
        </Button>
        <div>
          <label htmlFor={id} className="font-medium">
            Or paste the HTML
          </label>
          <Textarea
            id={id}
            rows={8}
            spellCheck={false}
            value={html}
            onChange={(event) => setHtml(event.target.value)}
            className="mt-1 max-h-[40vh] font-mono text-xs"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!html.trim()}>
            Add page
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
