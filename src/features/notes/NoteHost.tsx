import { Bold, Italic, List, Shapes, Trash2 } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFollowLink } from '@/navigation';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { cn } from '@/shared/lib/cn';
import { isEditable, keyOf, SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';
import { NoteText } from './NoteText';
import type * as NoteView from './note-view';
import { beginWriting, closeNote, useOpenNote, type OpenNote } from './open-note';

type NoteView = ReturnType<typeof NoteView.createNoteView>;

const WIDTH = 320;
const TALLEST = 420;
/** With less room than this below, it opens above when there is more. */
const ENOUGH = 260;
const GAP = 6;
/** The mouse needs a moment from the anchor into the note. */
const LEAVING = 260;
const SAVE_DELAY = 400;
/** What everybody expects to work everywhere. All other keys would also do something with a drawing behind the note. */
const KEYS_OF_APP: readonly string[] = [SHORTCUTS.save.keys, SHORTCUTS.search.keys];

let loaded: typeof NoteView | null = null;
/** What is needed for writing. Until it is there, a note can be read. */
export async function loadNoteView(): Promise<void> {
  loaded = await import('./note-view');
}

/** Shows the note that is open. Mounted once, next to the app. */
export function NoteHost() {
  const open = useOpenNote((state) => state.open);
  if (!open) return null;
  // Within a dialog, because everything outside of it is out of reach. A drawing in full leaves the rest of the page alone.
  const dialog = open.place.element()?.closest('[role="dialog"]:not([data-overlay="full"])');
  return createPortal(
    <Note key={open.key} note={open} isInDialog={Boolean(dialog)} />,
    dialog ?? document.body,
  );
}

function Note({ note, isInDialog }: { note: OpenNote; isInDialog: boolean }) {
  const { key, value, label, place, isWriting, isLeaving, readOnly = false } = note;
  const popup = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const view = useRef<NoteView>(null);
  const [hasView, setHasView] = useState(loaded !== null);
  const [state, setState] = useState<NoteView.NoteState>({
    isBold: false,
    isItalic: false,
    isList: false,
  });
  const [isAbove] = useState(() => opensAbove(note));
  const [opener] = useState(() => document.activeElement);
  const follow = useFollowLink();

  /** What is written, and what of it was handed over. */
  const text = useRef(value);
  const handedOver = useRef(value);
  const isTaken = useRef(false);
  const handOver = useDebouncedCallback(() => {
    if (isTaken.current || text.current === handedOver.current) return;
    handedOver.current = text.current;
    note.onChange?.(text.current);
  }, SAVE_DELAY);
  const close = (returnsFocus = false) => {
    handOver.flush();
    closeNote(key);
    if (returnsFocus) giveFocusBack(note, opener);
  };
  const remove = () => {
    const before = text.current;
    text.current = '';
    handOver.call();
    close(true);
    if (!before) return;
    toast({
      title: 'Note deleted',
      action: { label: 'Undo', onClick: () => note.onChange?.(before) },
    });
  };
  const makeConcept = () => {
    isTaken.current = true;
    handOver.cancel();
    closeNote(key);
    giveFocusBack(note, opener);
    note.onMakeConcept?.(text.current);
  };

  useEffect(() => {
    if (hasView || readOnly) return;
    loadNoteView().then(
      () => setHasView(true),
      // It can be read, and the next one tries again.
      console.warn,
    );
  }, [hasView, readOnly]);

  const change = useEffectEvent((next: string) => {
    text.current = next;
    handOver.call();
  });
  const canWrite = useEffectEvent(() => useOpenNote.getState().open?.isWriting ?? false);
  useLayoutEffect(() => {
    if (!field.current || readOnly || !hasView || !loaded) return;
    const created = loaded.createNoteView(field.current, value, {
      label,
      isEditable: () => canWrite(),
      onChange: (next) => change(next),
      onState: setState,
    });
    view.current = created;
    return () => {
      view.current = null;
      created.destroy();
    };
  }, [hasView, readOnly, value, label]);

  // A click on something that cannot have the focus, such as a canvas, would leave it nowhere, and the keys of a drawing would do nothing. Who clicks beside a text wants to leave it.
  const comeBack = useEffectEvent(() => {
    if (!isWriting || isEditable(opener)) return;
    setTimeout(() => {
      if (document.activeElement === document.body) giveFocusBack(note, opener);
    });
  });
  useEffect(() => () => comeBack(), []);

  // A click has put the cursor where it belongs.
  const hasClicked = useRef(false);
  useLayoutEffect(() => {
    if (!isWriting || !hasView || !view.current) return;
    view.current.setProps({});
    if (!hasClicked.current) loaded?.focusAtEnd(view.current);
  }, [isWriting, hasView]);

  usePosition(popup, note, isAbove, isInDialog);

  const press = useEffectEvent((event: PointerEvent) => {
    if (isLeaving || popup.current?.contains(event.target as Node)) return;
    close();
  });
  const keyDown = useEffectEvent((event: KeyboardEvent) => {
    if (isLeaving || event.isComposing) return;
    const isInside = popup.current?.contains(event.target as Node);
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      close(isWriting);
    } else if (isInside || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
      return;
    } else if (event.key === 'Enter' && place.hasFocus() && !readOnly) {
      event.stopPropagation();
      event.preventDefault();
      beginWriting(key);
    } else if (!isWriting && !(event.key === 'Tab' && place.hasFocus())) {
      // Somebody writes elsewhere.
      close();
    }
  });
  const focusIn = useEffectEvent(({ target }: FocusEvent) => {
    if (isLeaving || popup.current?.contains(target as Node) || place.hasFocus()) return;
    // Only from here to another place, such as the search.
    if (isWriting && view.current && !popup.current?.matches(':focus-within')) close();
  });
  useEffect(() => {
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('focusin', focusIn);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('focusin', focusIn);
    };
  }, []);

  const leave = useEffectEvent(() => close());
  useEffect(() => {
    if (isWriting || isLeaving) return;
    let timer = 0;
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
    };
    const move = (event: PointerEvent) => {
      const isHere =
        place.isAt(event) || place.hasFocus() || popup.current?.contains(event.target as Node);
      if (isHere) stop();
      else if (timer === 0) timer = window.setTimeout(leave, LEAVING);
    };
    const blur = () => {
      if (place.hasFocus() && timer === 0) timer = window.setTimeout(leave, LEAVING);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('focusout', blur);
    return () => {
      stop();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('focusout', blur);
    };
  }, [isWriting, isLeaving, place]);

  // Only what is written here stays here: a drawing listens to the whole page.
  useEffect(() => {
    const element = popup.current;
    const keep = (event: KeyboardEvent) => {
      if (!KEYS_OF_APP.includes(keyOf(event))) event.stopPropagation();
    };
    element?.addEventListener('keydown', keep);
    return () => element?.removeEventListener('keydown', keep);
  }, []);

  const run = (name: 'bold' | 'italic' | 'list') => {
    if (!view.current || !loaded) return;
    loaded.NOTE_COMMANDS[name](view.current.state, view.current.dispatch);
    view.current.focus();
  };
  const buttons = [
    { name: 'bold', icon: Bold, label: 'Bold', shortcut: 'mod+b', isOn: state.isBold },
    { name: 'italic', icon: Italic, label: 'Italic', shortcut: 'mod+i', isOn: state.isItalic },
    { name: 'list', icon: List, label: 'List', shortcut: 'mod+shift+8', isOn: state.isList },
  ] as const;

  return (
    <div
      ref={popup}
      role="dialog"
      aria-label={label}
      data-overlay
      data-note-popup
      popover={isInDialog ? 'manual' : undefined}
      onPointerDown={({ target }) => {
        if (isWriting || readOnly || !(target instanceof Element) || target.closest('a')) return;
        hasClicked.current = true;
        beginWriting(key);
        // At once, so that the browser puts the cursor where the click is.
        view.current?.setProps({});
      }}
      onClick={(event) => {
        const link = (event.target as Element).closest('a');
        if (!link || !view.current) return;
        event.preventDefault();
        const href = link.getAttribute('href')!;
        close();
        follow(href, event);
      }}
      className={cn(
        'fixed inset-auto z-50 m-0 flex max-w-80 flex-col overflow-hidden rounded-lg border-0 bg-raised p-0 text-fg shadow-popup transition-opacity duration-100 starting:opacity-0',
        isAbove && 'flex-col-reverse',
        isWriting ? 'w-80' : 'w-max min-w-24',
        isLeaving && 'pointer-events-none opacity-0',
      )}
    >
      <div
        className={cn('min-h-0 flex-1 overflow-y-auto px-3 py-2', isWriting && 'cursor-text')}
        onPointerDown={({ target, currentTarget }) => {
          // Below the last line.
          if (!isWriting || target !== currentTarget || !view.current) return;
          hasClicked.current = false;
          setTimeout(() => view.current && loaded?.focusAtEnd(view.current));
        }}
      >
        {hasView && !readOnly ? <div ref={field} /> : <NoteText note={value} />}
      </div>
      {isWriting && (
        <div
          role="toolbar"
          aria-label="Note"
          className={cn(
            'flex shrink-0 items-center gap-0.5 border-line px-1.5 py-1',
            isAbove ? 'border-b' : 'border-t',
          )}
          // The cursor stays in the note.
          onMouseDown={(event) => event.preventDefault()}
        >
          {buttons.map(({ name, icon, label: does, shortcut, isOn }) => (
            <IconButton
              key={name}
              size="sm"
              icon={icon}
              label={does}
              shortcut={shortcut}
              active={isOn}
              onClick={() => run(name)}
            />
          ))}
          <span className="flex-1" />
          {note.onMakeConcept && (
            <Button size="sm" variant="ghost" icon={Shapes} onClick={makeConcept}>
              Make it a concept
            </Button>
          )}
          <IconButton size="sm" icon={Trash2} label="Delete" onClick={remove} />
        </div>
      )}
    </div>
  );
}

/** Where the mouse is, or the first line. */
function lineOf({ place }: OpenNote): DOMRect {
  const rects = place.rects();
  const hovered = rects.find(
    ({ top, bottom, left, right }) =>
      pointer.y >= top && pointer.y <= bottom && pointer.x >= left && pointer.x <= right,
  );
  return hovered ?? rects[0]!;
}

const pointer = { x: -1, y: -1 };
window.addEventListener(
  'pointermove',
  ({ clientX, clientY }) => Object.assign(pointer, { x: clientX, y: clientY }),
  { capture: true, passive: true },
);

function opensAbove(note: OpenNote): boolean {
  const { top, bottom } = lineOf(note);
  const below = window.innerHeight - bottom;
  return below < ENOUGH && top > below;
}

/** Beside its anchor, and never outside of the window. What is written moves nothing that was there before. */
function usePosition(
  popupRef: React.RefObject<HTMLDivElement | null>,
  note: OpenNote,
  isAbove: boolean,
  isInDialog: boolean,
): void {
  const [line] = useState(() => note.place.rects().indexOf(lineOf(note)));
  const { place, isWriting, key } = note;
  const close = useEffectEvent(() => {
    if (!isWriting) closeNote(key);
  });
  useLayoutEffect(() => {
    const element = popupRef.current!;
    if (isInDialog) element.showPopover?.();
    const put = () => {
      const rects = place.rects();
      const { left, top, bottom } = rects[Math.max(0, line)] ?? rects[0]!;
      const { innerWidth, innerHeight } = window;
      const room = (isAbove ? top : innerHeight - bottom) - 2 * GAP;
      const height = Math.min(TALLEST, Math.max(room, 120));
      const x = Math.max(GAP, Math.min(left, innerWidth - WIDTH - GAP));
      const tall = Math.min(element.offsetHeight, height);
      const y = isAbove ? innerHeight - top + GAP : bottom + GAP;
      const edge = Math.max(GAP, Math.min(y, innerHeight - tall - GAP));
      element.style.maxHeight = `${height}px`;
      element.style.left = `${x}px`;
      element.style.top = isAbove ? 'auto' : `${edge}px`;
      element.style.bottom = isAbove ? `${edge}px` : 'auto';
    };
    put();
    const sizes = new ResizeObserver(put);
    sizes.observe(element);
    const scroll = ({ target }: Event) => {
      if (target instanceof Node && element.contains(target)) return;
      put();
      close();
    };
    window.addEventListener('resize', put);
    window.addEventListener('scroll', scroll, true);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', put);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [popupRef, place, line, isAbove, isInDialog]);
}

/** After Escape, the keyboard is where it was. The focus of an editor also brings back its cursor. */
function giveFocusBack({ place }: OpenNote, opener: Element | null): void {
  const around = place
    .element()
    ?.closest<HTMLElement>('[contenteditable="true"], [tabindex], button, a');
  const target = opener?.isConnected && opener !== document.body ? opener : around;
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}
