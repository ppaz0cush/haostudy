import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { finishBeforeLeaving } from '@/shared/lib/unfinished';

/** Nobody has to stay because of an image that never arrives. */
const LONGEST_WAIT = 10_000;

/** A pasted image is a part of the drawing only a moment later, and would be lost by leaving before. */
export function useImages() {
  const [isBusy, setBusy] = useState(false);
  const [isHolding, setHolding] = useState(false);
  const waiting = useRef<(() => void) | null>(null);
  const settle = () => {
    setBusy(false);
    waiting.current?.();
    waiting.current = null;
  };
  const giveUp = useEffectEvent(settle);
  useEffect(() => {
    if (!isBusy) return;
    const { promise, resolve } = Promise.withResolvers<void>();
    finishBeforeLeaving(promise);
    const timer = setTimeout(giveUp, LONGEST_WAIT);
    return () => {
      clearTimeout(timer);
      resolve();
    };
  }, [isBusy]);
  return {
    isBusy,
    isHolding,
    letGo: () => setHolding(false),
    noteBusy: (next: boolean) => {
      if (next) {
        setBusy(true);
        setHolding(true);
      } else if (isBusy) settle();
    },
    waitForImages: (then: () => void) => {
      if (isBusy) waiting.current = then;
      else then();
    },
  };
}

/** Whoever leaves the page meanwhile leaves it as soon as that is possible without losing anything. */
export function StayWhile({ isBusy, onDone }: { isBusy: boolean; onDone: () => void }) {
  /** The router knows it at once, but React hears of it a moment later, and the image can arrive in between. */
  const wantsToLeave = useRef(false);
  const blocker = useBlocker(() => {
    wantsToLeave.current = isBusy;
    return isBusy;
  });
  const { state } = blocker;
  const goOn = useEffectEvent(() => {
    if (blocker.state === 'blocked') {
      wantsToLeave.current = false;
      blocker.proceed();
    } else if (!wantsToLeave.current) onDone();
  });
  useEffect(() => {
    if (!isBusy && state !== 'proceeding') goOn();
  }, [isBusy, state]);
  return null;
}
