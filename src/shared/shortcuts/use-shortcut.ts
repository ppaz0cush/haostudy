import { createContext, use, useEffect, useEffectEvent } from 'react';

interface Binding {
  keys: string[];
  handler: (event: KeyboardEvent) => void;
  inInputs: boolean;
  outsidePanel: boolean;
  isFallback: boolean;
  isInFront: boolean;
}

/**
 * True for everything in something that covers the page (`data-in-front`) and has parts with keys of their own, such as a drawing with the page of a concept beside it. As long as
 * it is there, the page behind it gets no keys, and those for every page go on working.
 */
export const InFrontContext = createContext(false);
const isSomethingInFront = (): boolean => document.querySelector('[data-in-front]') !== null;

/**
 * The binding registered last wins, so an open dialog or panel overrides the page below it.
 * App-wide shortcuts are fallbacks: they never win over something more specific.
 */
const bindings: Binding[] = [];
const SEQUENCE_TIMEOUT = 900;
let pendingKey = '';
let pendingSince = 0;

export const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

/**
 * The keys that a field leaves to the page, in `data-yields`: those that mean nothing in it at the moment. An empty field,
 * for example, needs neither Space nor the arrow keys.
 */
const isYielded = (key: string, target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.dataset.yields?.split(' ').includes(key) ?? false);

/**
 * Whoever moves to a control with the keyboard expects these keys to press it or to move on. A link does
 * nothing with Space, so it still reveals the answer after a question was opened through its title.
 * The edge of the sidebar and messages can have the focus, too, and Tab has to lead out of them.
 */
const CONTROL_KEYS: Record<string, string> = {
  enter: 'a[href], button, summary',
  tab: 'a[href], button, summary, [role=separator], [role=region], [role=dialog]',
  space: 'button, summary',
};
const belongsToControl = (key: string, target: EventTarget | null): boolean => {
  const controls = CONTROL_KEYS[key];
  return controls !== undefined && target instanceof Element && target.matches(controls);
};

const isInside = (selector: string, target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(selector) !== null;

/** Whether the user was in the side panel last, for when the focus is nowhere. */
let wasInPanel = false;

function rememberPlace({ target }: Event): void {
  // A menu belongs to the place where it was opened.
  if (!isInside('[data-overlay]', target)) wasInPanel = isInside('[data-panel]', target);
}

/** What has the focus can disappear, like the connection that was just deleted in the panel. */
function isInPanel(target: EventTarget | null): boolean {
  if (target !== document.body) return isInside('[data-panel]', target);
  wasInPanel &&= document.querySelector('[data-panel]') !== null;
  return wasInPanel;
}

/** A pressed key in the form that SHORTCUTS uses. For a list of rows, which gets its keys first. */
export function keyOf(event: KeyboardEvent): string {
  const key = event.key === ' ' ? 'space' : event.key.toLowerCase();
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('mod');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  // Shifted digits report their symbol, so use the physical key for combinations like Shift+1.
  parts.push(/^Digit\d$/.test(event.code) ? event.code.slice(5) : key);
  return parts.join('+');
}

/** The key together with the one pressed right before it, such as "g s". Empty when there was none. */
const sequenceOf = (event: KeyboardEvent): string =>
  pendingKey && event.timeStamp - pendingSince < SEQUENCE_TIMEOUT
    ? `${pendingKey} ${keyOf(event)}`
    : '';

/**
 * Whether this key completes a shortcut of two keys. Components that handle single keys themselves
 * get to see it first and have to let it pass.
 */
export function completesSequence(event: KeyboardEvent): boolean {
  const sequence = sequenceOf(event);
  return bindings.some(({ keys }) => keys.includes(sequence));
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return;
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
  // Something that covers the whole app has its own keys.
  if (document.querySelector('[data-overlay="full"]')) return;
  const key = keyOf(event);
  const sequence = sequenceOf(event);
  pendingKey = '';
  const editing = isEditable(event.target) && !isYielded(key, event.target);
  // Menus, pickers and dialogs handle their own keys.
  const inOverlay = isInside('[data-overlay]', event.target);
  const inPanel = isInPanel(event.target);
  if (belongsToControl(key, event.target)) return;
  const isBehind = isSomethingInFront();
  for (const candidate of [sequence, key]) {
    if (!candidate) continue;
    const binding = bindings.findLast(
      ({ keys, inInputs, outsidePanel, isFallback, isInFront }) =>
        keys.includes(candidate) &&
        (!isBehind || isInFront || isFallback) &&
        (inInputs || (!editing && !inOverlay)) &&
        !(outsidePanel && inPanel),
    );
    if (binding) {
      event.preventDefault();
      binding.handler(event);
      return;
    }
  }
  if (
    !editing &&
    !inOverlay &&
    bindings.some(({ keys }) => keys.some((k) => k.startsWith(`${key} `)))
  ) {
    pendingKey = key;
    pendingSince = event.timeStamp;
  }
}

function listen(): void {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('focusin', rememberPlace);
  // Clicking on something that cannot have the focus takes it away from what had it.
  window.addEventListener('pointerdown', rememberPlace, { capture: true });
}

function stopListening(): void {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('focusin', rememberPlace);
  window.removeEventListener('pointerdown', rememberPlace, { capture: true });
  wasInPanel = false;
}

/**
 * Runs `onCopy` and `onPaste` when the user copies or pastes outside of fields, menus and the side panel. The browser binds
 * the keys itself, and only then gives access to the clipboard without asking. The handlers say whether they have done
 * something. Needs a `useShortcut` on the same page, which notices where the user was last.
 */
export function useClipboard(handlers: {
  onCopy: (data: DataTransfer) => boolean;
  onPaste: (data: DataTransfer) => boolean;
}): void {
  const isInFront = use(InFrontContext);
  const handle = useEffectEvent((event: ClipboardEvent) => {
    const { target, clipboardData, defaultPrevented } = event;
    const isElsewhere =
      isEditable(target) || isInside('[data-overlay]', target) || isInPanel(target);
    const isCovered =
      document.querySelector('[data-overlay="full"]') !== null ||
      (!isInFront && isSomethingInFront());
    if (!clipboardData || defaultPrevented || isElsewhere || isCovered) return;
    // Words that the user has marked, for example in a message, are what he wants to copy.
    const isCopy = event.type === 'copy';
    if (isCopy && document.getSelection()?.isCollapsed === false) return;
    if (isCopy ? handlers.onCopy(clipboardData) : handlers.onPaste(clipboardData)) {
      event.preventDefault();
    }
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => handle(event);
    document.addEventListener('copy', listener);
    document.addEventListener('paste', listener);
    return () => {
      document.removeEventListener('copy', listener);
      document.removeEventListener('paste', listener);
    };
  }, []);
}

interface ShortcutOptions {
  enabled?: boolean;
  inInputs?: boolean;
  isFallback?: boolean;
  /** Not while the focus is in the side panel. For keys that act on what is selected next to it. */
  outsidePanel?: boolean;
}

/**
 * Runs `handler` when the shortcut is pressed. Ignored while typing unless `inInputs` is set, and
 * left to the button or link that has the focus when it needs the key itself.
 * Pass keys from SHORTCUTS so that the help dialog stays complete.
 */
export function useShortcut(
  keys: string | readonly string[],
  handler: (event: KeyboardEvent) => void,
  {
    enabled = true,
    inInputs = false,
    isFallback = false,
    outsidePanel = false,
  }: ShortcutOptions = {},
): void {
  const isInFront = use(InFrontContext);
  const onTrigger = useEffectEvent(handler);
  const joined = typeof keys === 'string' ? keys : keys.join('|');
  useEffect(() => {
    if (!enabled) return;
    const binding: Binding = {
      keys: joined.split('|'),
      handler: (event) => onTrigger(event),
      inInputs,
      outsidePanel,
      isFallback,
      isInFront,
    };
    if (bindings.length === 0) listen();
    if (isFallback) bindings.unshift(binding);
    else bindings.push(binding);
    return () => {
      bindings.splice(bindings.indexOf(binding), 1);
      if (bindings.length === 0) stopListening();
    };
  }, [joined, enabled, inInputs, isFallback, outsidePanel, isInFront]);
}
