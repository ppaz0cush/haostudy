import { useEffect, useEffectEvent, useRef } from 'react';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

/**
 * A name and Enter, which is all that a new concept needs. Shift+Enter starts another line of it. Null when he closes it without one. It answers once the popup is gone and has given the
 * keyboard back, so that whoever asks can put it somewhere else.
 */
export const askForName = (anchor: PopupAnchor, label: string): Promise<string | null> =>
  new Promise((resolve) => {
    openPopover(anchor, (close) => <NameForm label={label} onName={resolve} close={close} />);
  });

function NameForm({
  label,
  onName,
  close,
}: {
  label: string;
  onName: (name: string | null) => void;
  close: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const given = useRef<string | null>(null);
  const onClosed = useEffectEvent(() => onName(given.current));
  useEffect(() => {
    const element = form.current;
    // React also runs this for a form that stays, to find mistakes during development.
    return () => void setTimeout(() => element?.isConnected || onClosed());
  }, []);
  return (
    <form
      ref={form}
      className="p-2"
      onSubmit={(event) => {
        event.preventDefault();
        given.current = textIn(event.currentTarget, 'name') || null;
        if (given.current) close();
      }}
    >
      <LineInput name="name" aria-label={label} placeholder={label} autoFocus className="w-80" />
    </form>
  );
}
