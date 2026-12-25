import { useEffect, useEffectEvent } from 'react';

interface Binding {
  keys: string[];
  handler: (event: KeyboardEvent) => void;
  inInputs: boolean;
}

/**
 * The binding registered last wins, so an open dialog or panel overrides the page below it.
 * App-wide shortcuts are fallbacks: they never win over something more specific.
 */
const bindings: Binding[] = [];
const SEQUENCE_TIMEOUT = 900;
let pendingKey = '';
let pendingSince = 0;

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

function keyOf(event: KeyboardEvent): string {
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
  const editing = isEditable(event.target);
  // Menus, pickers and dialogs handle their own keys.
  const inOverlay = event.target instanceof Element && event.target.closest('[data-overlay]');
  for (const candidate of [sequence, key]) {
    if (!candidate) continue;
    const binding = bindings.findLast(
      ({ keys, inInputs }) => keys.includes(candidate) && (inInputs || (!editing && !inOverlay)),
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

interface ShortcutOptions {
  enabled?: boolean;
  inInputs?: boolean;
  isFallback?: boolean;
}

/**
 * Runs `handler` when the shortcut is pressed. Ignored while typing unless `inInputs` is set.
 * Pass keys from SHORTCUTS so that the help dialog stays complete.
 */
export function useShortcut(
  keys: string | readonly string[],
  handler: (event: KeyboardEvent) => void,
  { enabled = true, inInputs = false, isFallback = false }: ShortcutOptions = {},
): void {
  const onTrigger = useEffectEvent(handler);
  const joined = typeof keys === 'string' ? keys : keys.join('|');
  useEffect(() => {
    if (!enabled) return;
    const binding: Binding = {
      keys: joined.split('|'),
      handler: (event) => onTrigger(event),
      inInputs,
    };
    if (bindings.length === 0) window.addEventListener('keydown', onKeyDown);
    if (isFallback) bindings.unshift(binding);
    else bindings.push(binding);
    return () => {
      bindings.splice(bindings.indexOf(binding), 1);
      if (bindings.length === 0) window.removeEventListener('keydown', onKeyDown);
    };
  }, [joined, enabled, inInputs, isFallback]);
}
