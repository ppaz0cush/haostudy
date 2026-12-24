import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { useApplyPreferences } from '@/shared/preferences';
import { Toaster } from '@/shared/ui/Toaster';
import { TooltipProvider } from '@/shared/ui/Tooltip';
import { router } from './router';
import { preloadFeatures } from './startup';

export function App() {
  useApplyPreferences();
  useEffect(preloadFeatures, []);
  return (
    <TooltipProvider delay={450}>
      <RouterProvider router={router} />
      <Toaster />
    </TooltipProvider>
  );
}
