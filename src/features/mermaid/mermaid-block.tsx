import { Copy, Pencil, Trash2, Workflow } from 'lucide-react';
import { kindOfMermaid, MERMAID_BLOCK, mermaidAddress } from '@/domain';
import { cursorAnchor, definePageBlock, type PageBlockProps } from '@/features/documents';
import { useResolvedTheme } from '@/shared/preferences';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { askForDiagram, type Diagram } from './DiagramForm';

/** A diagram that is written as code: a label on the page, which opens it at mermaid.live. */
export const mermaidBlock = definePageBlock<Diagram>({
  id: MERMAID_BLOCK,
  label: 'Mermaid',
  icon: Workflow,
  aliases: ['diagram', 'sequence', 'flowchart', 'class', 'state', 'uml', 'chatgpt', 'code'],
  props: { code: '', name: '' },
  async begin() {
    const diagram = await askForDiagram(cursorAnchor());
    return diagram && { label: 'Add Mermaid', make: () => diagram };
  },
  opensWithEnter: true,
  Content: MermaidLabel,
  inWords: ({ code, name }) => (
    <div>
      {name && <p>{name}</p>}
      <pre>
        <code className="language-mermaid">{code}</code>
      </pre>
    </div>
  ),
});

function MermaidLabel({ props, onChange, onRemove }: PageBlockProps<Diagram>) {
  const { code, name } = props;
  const theme = useResolvedTheme();
  const title = name || kindOfMermaid(code);
  const entriesFor = (anchor: PopupAnchor): MenuEntry[] => [
    ...(onChange
      ? [
          {
            label: 'Change code',
            icon: Pencil,
            onSelect: () =>
              void askForDiagram(anchor, props).then((diagram) => diagram && onChange(diagram)),
          },
        ]
      : []),
    { label: 'Copy code', icon: Copy, onSelect: () => void copyCode(code) },
    ...(onRemove ? [{ label: 'Delete', icon: Trash2, danger: true, onSelect: onRemove }] : []),
  ];
  return (
    <a
      // A tab that is opened after waiting would be blocked, so the address is ready before the click.
      href={mermaidAddress(code, theme)}
      target="_blank"
      rel="noopener noreferrer"
      title="Open the diagram in a new tab"
      draggable={false}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        openMenu({ x: event.clientX, y: event.clientY }, entriesFor(event.currentTarget));
      }}
      // Not like a link in the text.
      className="my-0.5 flex w-fit max-w-full items-center gap-2 rounded-md border border-line px-2.5 py-1 text-fg-muted! no-underline! hover:bg-hover hover:text-fg!"
    >
      <Workflow size={15} aria-hidden className="shrink-0 text-fg-faint" />
      <span className="truncate">{title ? `Mermaid · ${title}` : 'Mermaid'}</span>
    </a>
  );
}

async function copyCode(code: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(code);
    toast({ title: 'Copied the code' });
  } catch {
    toast({ title: 'The code could not be copied' });
  }
}
