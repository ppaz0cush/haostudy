import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { IS_WIKI } from '@/shared/config/space';
import { connectTab } from './connection';

/** Lets an AI see and open pages in this tab for as long as the app is shown. */
export function useOpenTab(): void {
  const navigate = useNavigate();
  const open = useEffectEvent((path: string) => navigate(path));
  useEffect(() => {
    // The website has nothing for it to connect with. Building it for there leaves all of this out. The Wiki has no server yet.
    if (import.meta.env.MODE === 'production' || IS_WIKI) return;
    return connectTab((path) => open(path));
  }, []);
}
