import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { offerUnsavedFromBefore } from '@/features/settings';
import { useApplyPreferences } from '@/shared/preferences';
import { Toaster } from '@/shared/ui/Toaster';
import { TooltipProvider } from '@/shared/ui/Tooltip';
import { plugIn } from './plugged-in';
import { router } from './router';
import { announceUnreadable, preloadFeatures } from './startup';

plugIn();

export function App() {
  useApplyPreferences();
  useEffect(preloadFeatures, []);
  // Not earlier, because nobody would show the message.
  useEffect(announceUnreadable, []);
  useEffect(() => void offerUnsavedFromBefore().catch(console.warn), []);
  return (
    <TooltipProvider delay={450}>
      <RouterProvider router={router} />
      <Toaster />
    </TooltipProvider>
  );
}
