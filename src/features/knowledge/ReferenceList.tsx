import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { createId, type ExternalReference } from '@/domain';
import { textIn } from '@/shared/lib/form-text';
import { Button, IconButton } from '@/shared/ui/Button';
import { Input, LineInput } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';

interface ReferenceListProps {
  references: readonly ExternalReference[];
  onChange: (references: readonly ExternalReference[]) => void;
}

/** Links to external sources such as documentation. */
export function ReferenceList({ references, onChange }: ReferenceListProps) {
  const edit = (anchor: PopupAnchor, reference?: ExternalReference) =>
    openPopover(anchor, (close) => (
      <ReferenceForm
        reference={reference}
        onSubmit={(next) => {
          onChange(
            reference
              ? references.map((item) => (item.id === next.id ? next : item))
              : [...references, next],
          );
          close();
        }}
      />
    ));

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {references.map((reference) => (
        <div key={reference.id} className="group flex h-7 items-center gap-1">
          <ReferenceLink reference={reference} />
          <IconButton
            icon={Pencil}
            size="sm"
            label="Edit link"
            onClick={(event) => edit(event.currentTarget, reference)}
            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          />
          <IconButton
            icon={Trash2}
            size="sm"
            label="Remove link"
            onClick={() => onChange(references.filter((item) => item.id !== reference.id))}
            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          />
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        icon={Plus}
        onClick={(event) => edit(event.currentTarget)}
        className="-ml-1.5 self-start"
      >
        Add link
      </Button>
    </div>
  );
}

/** The same links where they are only read. Nothing when there are none. */
export function ReferenceLinks({ references }: Pick<ReferenceListProps, 'references'>) {
  if (references.length === 0) return null;
  return (
    <ul aria-label="References" className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {references.map((reference) => (
        <li key={reference.id} className="flex min-w-0">
          <ReferenceLink reference={reference} />
        </li>
      ))}
    </ul>
  );
}

const ReferenceLink = ({ reference: { title, url } }: { reference: ExternalReference }) => (
  <a
    href={url}
    target="_blank"
    rel="noreferrer"
    title={url}
    className="flex min-w-0 items-center gap-1.5 text-accent hover:underline"
  >
    <span className="truncate">{title}</span>
    <ExternalLink size={12} aria-hidden className="shrink-0" />
  </a>
);

/** Adds https:// when it was left out; other schemes are rejected. */
function normalizeUrl(input: string): string | null {
  const text = input.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function ReferenceForm({
  reference,
  onSubmit,
}: {
  reference?: ExternalReference;
  onSubmit: (reference: ExternalReference) => void;
}) {
  return (
    <form
      className="flex w-76 flex-col gap-2 p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const url = normalizeUrl(String(data.get('url')));
        const field = form.elements.namedItem('url') as HTMLInputElement;
        field.setCustomValidity(url ? '' : 'Enter a web address');
        if (!url) {
          field.reportValidity();
          return;
        }
        const title = textIn(form, 'title') || new URL(url).hostname;
        onSubmit({ id: reference?.id ?? createId('ref'), title, url });
      }}
    >
      <Input
        name="url"
        aria-label="Address"
        placeholder="https://…"
        autoFocus
        required
        defaultValue={reference?.url}
        onInput={(event) => event.currentTarget.setCustomValidity('')}
      />
      <LineInput
        name="title"
        aria-label="Title"
        placeholder="Title (optional)"
        defaultValue={reference?.title}
      />
      <Button type="submit" variant="primary" className="self-end">
        {reference ? 'Save' : 'Add link'}
      </Button>
    </form>
  );
}
