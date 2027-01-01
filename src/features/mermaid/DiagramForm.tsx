import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { isMermaidLink, mermaidCodeIn, onOneLine, readMermaidLink } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { Input, Textarea } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

/** As the block stores it. */
export interface Diagram {
  code: string;
  /** Empty: then the label says the kind. */
  name: string;
  [other: string]: string;
}

/** Null when he gives up, and when there is no code. */
export const askForDiagram = (
  anchor: PopupAnchor,
  given: Diagram = { code: '', name: '' },
): Promise<Diagram | null> =>
  new Promise((resolve) => {
    openPopover(anchor, (close) => <DiagramForm given={given} onAnswer={resolve} close={close} />);
  });

interface DiagramFormProps {
  given: Diagram;
  /** Only the first answer counts. */
  onAnswer: (diagram: Diagram | null) => void;
  close: () => void;
}

/** The code, or a link of mermaid.live, which becomes its code at once. Leaving it keeps what is written, except with Escape. */
function DiagramForm({ given, onAnswer, close }: DiagramFormProps) {
  const [code, setCode] = useState(given.code);
  const [name, setName] = useState(given.name);
  const [isUnreadable, setUnreadable] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const isGivenUp = useRef(false);

  const isLink = isMermaidLink(code);
  const answer = () => {
    const diagram = { code: mermaidCodeIn(code), name: onOneLine(name) };
    onAnswer(diagram.code && !isLink && !isGivenUp.current ? diagram : null);
  };
  const onClosed = useEffectEvent(answer);
  useEffect(() => {
    const element = form.current;
    // React also runs this for a form that stays, to find mistakes during development.
    // At once, because the same click can lead to another page.
    return () => {
      if (!element?.isConnected) onClosed();
    };
  }, []);

  const change = (next: string) => {
    setCode(next);
    setUnreadable(false);
    if (!isMermaidLink(next)) return;
    void readMermaidLink(next).then((read) => {
      setUnreadable(read === null);
      // He may have gone on writing.
      if (read !== null) setCode((present) => (present === next ? read : present));
    });
  };

  return (
    <form
      ref={form}
      className="flex w-120 max-w-[calc(100vw-2rem)] flex-col gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (isLink || !code.trim()) return;
        answer();
        close();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') isGivenUp.current = true;
        if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }}
    >
      <Textarea
        aria-label="Code"
        aria-invalid={isUnreadable || undefined}
        placeholder="Paste the code, or a link of mermaid.live"
        autoFocus
        rows={10}
        spellCheck={false}
        wrap="off"
        value={code}
        onChange={({ target }) => change(target.value)}
        className="max-h-[50vh] font-mono text-xs [font-variant-ligatures:none]"
      />
      {isUnreadable && (
        <p role="status" className="px-1 text-xs text-fg-muted">
          This link cannot be read. Open it, and copy the code from there.
        </p>
      )}
      <div className="flex gap-2">
        <Input
          aria-label="Name of the diagram"
          placeholder="Name, if you like"
          value={name}
          onChange={({ target }) => setName(target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          title="Ctrl+Enter"
          disabled={!code.trim() || isLink}
        >
          Save
        </Button>
      </div>
    </form>
  );
}
