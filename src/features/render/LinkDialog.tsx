import { useId, useState, type FormEvent } from 'react';
import type { RenderPage } from '@/contract';
import { useRender } from '@/data/render';
import { toPageLink } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { addressOf, changePage } from './page-actions';

/** Gives a page another link. What the user types becomes one that can stand in an address, and he sees which. */
export function LinkDialog({ page, onClose }: { page: RenderPage; onClose: () => void }) {
  const id = useId();
  const [text, setText] = useState(page.link);
  const pages = useRender((state) => state.pages) ?? [];
  const link = toPageLink(text);
  const owner = pages.find((other) => other.id !== page.id && other.link === link);
  const problem = owner
    ? `“${owner.title}” has this link.`
    : link
      ? null
      : 'It needs a letter or a digit.';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    onClose();
    if (link !== page.link) void changePage(page, { link });
  };
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Change link"
      description="Whoever has the link from before cannot open the page any more."
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4 px-4 pt-1 pb-4">
        <div>
          <label htmlFor={id} className="font-medium">
            Link
          </label>
          <Input
            id={id}
            autoFocus
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onFocus={(event) => event.target.select()}
            aria-describedby={`${id}-result`}
            className="mt-1"
          />
          <p
            id={`${id}-result`}
            role="status"
            className={`mt-1.5 text-xs wrap-anywhere ${problem ? 'text-danger' : 'text-fg-muted'}`}
          >
            {problem ?? addressOf({ link })}
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={problem !== null}>
            Change link
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
