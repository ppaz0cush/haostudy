import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { createId, type Concept, type ExternalReference } from '@/domain';
import { Button, IconButton } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { conceptActions } from './concept-actions';

/** Links to external sources such as documentation. */
export function ReferenceList({ concept }: { concept: Concept }) {
  const save = (references: readonly ExternalReference[]) =>
    conceptActions.update([concept.id], { references }, 'Edit references');

  const edit = (anchor: PopupAnchor, reference?: ExternalReference) =>
    openPopover(anchor, (close) => (
      <ReferenceForm
        reference={reference}
        onSubmit={(next) => {
          save(
            reference
              ? concept.references.map((item) => (item.id === next.id ? next : item))
              : [...concept.references, next],
          );
          close();
        }}
      />
    ));

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {concept.references.map((reference) => (
        <div key={reference.id} className="group flex h-7 items-center gap-1">
          <a
            href={reference.url}
            target="_blank"
            rel="noreferrer"
            title={reference.url}
            className="flex min-w-0 items-center gap-1.5 text-accent hover:underline"
          >
            <span className="truncate">{reference.title}</span>
            <ExternalLink size={12} aria-hidden className="shrink-0" />
          </a>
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
            onClick={() => save(concept.references.filter((item) => item.id !== reference.id))}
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
        const title = String(data.get('title')).trim() || new URL(url).hostname;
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
      <Input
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
