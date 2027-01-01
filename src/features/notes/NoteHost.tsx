import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { Textarea } from '@/shared/ui/Input';
import { closeNote, useOpenNote } from './open-note';

type OpenNote = NonNullable<ReturnType<typeof useOpenNote.getState>['open']>;

const WIDTH = 320;
const GAP = 6;
/** The mouse needs a moment from the anchor into the note. */
const LEAVING = 300;

/** Shows the note that is open. Mounted once, next to the app. */
export function NoteHost() {
  const open = useOpenNote((state) => state.open);
  return open && <Note key={open.key} note={open} />;
}

/** For now, a field with the Markdown as it is stored. Package B makes it what docs/redesign/model.md says. */
function Note({ note }: { note: OpenNote }) {
  const { value, label, place, readOnly = false, onChange, onMakeConcept } = note;
  const [text, setText] = useState(value);
  const [isWriting, setIsWriting] = useState(note.isWriting ?? false);
  const popup = useRef<HTMLDivElement>(null);
  const [box] = useState(() => place.getBoundingClientRect());

  const isTaken = useRef(false);
  const commit = useEffectEvent(() => {
    if (!isTaken.current && text !== value) onChange?.(text);
  });
  // However it closes, also when another note takes its place.
  useEffect(() => () => commit(), []);
  const close = useEffectEvent(() => closeNote(note.key));
  useEffect(() => {
    const isOutside = ({ target }: Event) => !popup.current?.contains(target as Node);
    const press = (event: PointerEvent) => isOutside(event) && close();
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  useEffect(() => {
    if (isWriting) return;
    let timer = 0;
    const move = ({ clientX: x, clientY: y, target }: PointerEvent) => {
      const { left, right, top, bottom } = place.getBoundingClientRect();
      const isOnAnchor = x >= left && x <= right && y >= top && y <= bottom;
      if (isOnAnchor || popup.current?.contains(target as Node)) {
        clearTimeout(timer);
        timer = 0;
      } else if (timer === 0) timer = window.setTimeout(close, LEAVING);
    };
    window.addEventListener('pointermove', move);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
    };
  }, [isWriting, place]);

  const isBelow = box.bottom < window.innerHeight * 0.6;
  return (
    <div
      ref={popup}
      role="dialog"
      aria-label={label}
      data-overlay
      style={{
        width: WIDTH,
        left: Math.max(GAP, Math.min(box.left, window.innerWidth - WIDTH - GAP)),
        ...(isBelow ? { top: box.bottom + GAP } : { bottom: window.innerHeight - box.top + GAP }),
      }}
      className="fixed z-50 flex flex-col gap-2 rounded-lg bg-raised p-2 shadow-popup"
    >
      <Textarea
        aria-label={label}
        rows={2}
        value={text}
        readOnly={readOnly}
        autoFocus={isWriting}
        onFocus={() => setIsWriting(true)}
        onChange={(event) => setText(event.target.value)}
        className="field-sizing-content max-h-60 resize-none"
      />
      {onMakeConcept && !readOnly && (
        <Button
          onClick={() => {
            isTaken.current = true;
            closeNote(note.key);
            onMakeConcept(text);
          }}
          className="self-start"
        >
          Make it a concept
        </Button>
      )}
    </div>
  );
}
