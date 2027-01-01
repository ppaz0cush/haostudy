import { useEffect, useEffectEvent, useRef } from 'react';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

/**
 * A name and Enter, which is all that a new concept needs. Shift+Enter starts another line of it. Null when he closes it without one. Whoever asks can give the keyboard to something
 * else right away, such as the text in which he goes on writing: the popup gives it back only as long as it has it.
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
  /** Only the first answer counts. */
  onName: (name: string | null) => void;
  close: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const onClosed = useEffectEvent(() => onName(null));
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
        const name = textIn(event.currentTarget, 'name');
        if (!name) return;
        onName(name);
        close();
      }}
    >
      <LineInput name="name" aria-label={label} placeholder={label} autoFocus className="w-80" />
    </form>
  );
}
