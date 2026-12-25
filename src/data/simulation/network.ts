import { currentTab, onNoComputer } from '../testing-computer';
import type { Network } from '../testing-server';
import type { Random } from './random';

export type Connection = 'works' | 'offline' | 'loses answers' | 'server is full' | 'server fails';

const wait = (delay: number) => new Promise<void>((resolve) => void setTimeout(resolve, delay));

const refuse = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status });

/**
 * The way between a tab and the server. It takes a different time for each request, so answers can overtake each
 * other. What is on its way to the server when the tab is closed may still arrive, or not.
 */
export function createRoute(
  random: Random,
  getConnection: () => Connection,
): NonNullable<Network['travel']> {
  const delay = () => (random.chance(0.1) ? random.below(3000) : random.below(80));
  const checkOffline = () => {
    if (getConnection() === 'offline') throw new TypeError('Failed to fetch');
  };
  return async (arrive, isReading) => {
    checkOffline();
    await onNoComputer(() => wait(delay()));
    if (!currentTab().isOpen && random.chance(0.5)) return new Promise(() => {});
    checkOffline();
    const connection = getConnection();
    if (!isReading && connection === 'server is full') return refuse(507, 'storage_full');
    if (!isReading && connection === 'server fails') return refuse(500, 'internal');
    const answer = await arrive();
    await wait(delay());
    checkOffline();
    if (!isReading && getConnection() === 'loses answers') throw new TypeError('Failed to fetch');
    return answer;
  };
}
