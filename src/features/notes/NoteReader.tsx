import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/shared/lib/cn';
import { NoteText } from './NoteText';
import { closeNote, useOpenNote, type OpenNote } from './open-note';
import { opensAbove, useLeaving, usePosition } from './popup-place';

/** Shows the note that is open where nobody can write, as on the page for strangers. The app has `NoteHost`, which looks the same. */
export function NoteReader() {
  const open = useOpenNote((state) => state.open);
  return open && createPortal(<Note key={open.key} note={open} />, document.body);
}

function Note({ note }: { note: OpenNote }) {
  const { key, value, label, isLeaving } = note;
  const popup = useRef<HTMLDivElement>(null);
  const [isAbove] = useState(() => opensAbove(note));
  const close = () => closeNote(key);
  usePosition(popup, note, isAbove, false);
  useLeaving(popup, note, close);

  const press = useEffectEvent((event: Event) => {
    if (!popup.current?.contains(event.target as Node)) close();
  });
  const keyDown = useEffectEvent(({ key: name }: KeyboardEvent) => name === 'Escape' && close());
  useEffect(() => {
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', keyDown, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', keyDown, true);
    };
  }, []);

  return (
    <div
      ref={popup}
      role="dialog"
      aria-label={label}
      className={cn(
        'fixed inset-auto z-50 w-max max-w-80 min-w-24 overflow-y-auto rounded-lg bg-raised px-3 py-2 text-fg shadow-popup transition-opacity duration-100 starting:opacity-0',
        isLeaving && 'pointer-events-none opacity-0',
      )}
    >
      <NoteText note={value} />
    </div>
  );
}
