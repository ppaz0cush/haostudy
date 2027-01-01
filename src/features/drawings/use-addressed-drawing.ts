import { useEffect, useLayoutEffect } from 'react';
import { useBlocker } from 'react-router';
import { usePageDrawing } from '@/navigation';
import { LONGEST_WAIT, showOnFullScreen, useOpenDrawing } from './drawing-session';

const drawingAt = (search: string) => new URLSearchParams(search).get('drawing');

/** In Tech and Life, the address says which drawing is on the full screen, so going back closes it, and it is there again after a reload. */
export function useAddressedDrawing(): void {
  const { drawingId, pageOf } = usePageDrawing();
  useLayoutEffect(() => showOnFullScreen(drawingId, pageOf), [drawingId, pageOf]);

  // A pasted image is a part of the drawing only a moment later, and would be lost by leaving before.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      useOpenDrawing.getState().isBusy &&
      drawingAt(currentLocation.search) !== drawingAt(nextLocation.search),
  );
  const isBusy = useOpenDrawing((state) => state.isBusy);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (!isBusy) return blocker.proceed();
    useOpenDrawing.setState({ isClosing: true });
    const timer = setTimeout(() => blocker.proceed(), LONGEST_WAIT);
    return () => clearTimeout(timer);
  }, [blocker, isBusy]);
}
