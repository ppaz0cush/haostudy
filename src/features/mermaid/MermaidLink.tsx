import { Workflow } from 'lucide-react';
import type { MouseEvent } from 'react';
import { kindOfMermaid, mermaidAddress } from '@/domain';

interface MermaidLinkProps {
  code: string;
  /** Empty when he has given it none. */
  name: string;
  theme: 'dark' | 'light';
  onContextMenu?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

/** What a page shows of a diagram that is written as code: a label that opens it at mermaid.live. */
export function MermaidLink({ code, name, theme, onContextMenu }: MermaidLinkProps) {
  const title = name || kindOfMermaid(code);
  return (
    <a
      // A tab that is opened after waiting would be blocked, so the address is ready before the click.
      href={mermaidAddress(code, theme)}
      target="_blank"
      rel="noopener noreferrer"
      title="Open the diagram in a new tab"
      draggable={false}
      onContextMenu={onContextMenu}
      // Not like a link in the text.
      className="my-0.5 flex w-fit max-w-full items-center gap-2 rounded-md border border-line px-2.5 py-1 text-fg-muted! no-underline! hover:bg-hover hover:text-fg!"
    >
      <Workflow size={15} aria-hidden className="shrink-0 text-fg-faint" />
      <span className="truncate">{title ? `Mermaid · ${title}` : 'Mermaid'}</span>
    </a>
  );
}
