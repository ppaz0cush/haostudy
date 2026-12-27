import { useEffect, useState } from 'react';

const MOMENT = 500;

/**
 * Whether the user has been busy with this window for a moment. The page of an AI can open it under its own window and take that one away in the
 * middle of a double click. With a password that the browser has filled in, the second click would let somebody in.
 */
export function useAttention(): boolean {
  const [hasAttention, setHasAttention] = useState(false);
  useEffect(() => {
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true };
    let timer: number | undefined;
    const notice = () => {
      if (timer) return;
      timer = window.setTimeout(() => setHasAttention(true), MOMENT);
    };
    const forget = () => {
      window.clearTimeout(timer);
      timer = undefined;
      setHasAttention(false);
    };
    for (const event of ['pointermove', 'pointerdown', 'keydown']) {
      window.addEventListener(event, notice, options);
    }
    window.addEventListener('blur', forget, { signal: listeners.signal });
    return () => {
      listeners.abort();
      window.clearTimeout(timer);
    };
  }, []);
  return hasAttention;
}
