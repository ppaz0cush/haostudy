import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { connectTab } from './connection';

/** Lets an AI see and open pages in this tab for as long as the app is shown. */
export function useOpenTab(): void {
  const navigate = useNavigate();
  const open = useEffectEvent((path: string) => navigate(path));
  useEffect(() => {
    // The website has nothing for it to connect with. Building it for there leaves all of this out.
    if (import.meta.env.MODE === 'production') return;
    return connectTab((path) => open(path));
  }, []);
}
