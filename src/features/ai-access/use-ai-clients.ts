import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router';
import { startAiConnection } from './connection';

/** Answers AI clients for as long as the app is shown. Does nothing until it is switched on. */
export function useAiClients(): void {
  const navigate = useNavigate();
  const open = useEffectEvent((path: string) => navigate(path));
  useEffect(() => startAiConnection((path) => open(path)), []);
}
