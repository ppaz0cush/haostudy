import type { Env } from '../env';

/** What the public address is called on a computer that has no Worker of its own for it. Browsers know that every name below "localhost" is this computer. */
const NAME_HERE = 'render.localhost';

/** Whether everybody asks here, and not the app. On the website never: there, what everybody asks for comes through the door. */
export const isPublicAddress = (url: string, { ENVIRONMENT }: Pick<Env, 'ENVIRONMENT'>): boolean =>
  ENVIRONMENT !== 'production' && new URL(url).hostname === NAME_HERE;

/** Where everybody finds what is public, for an app that was opened at this address. */
export function publicAddress(
  { RENDER_ADDRESS }: Pick<Env, 'RENDER_ADDRESS'>,
  url: string,
): string {
  if (RENDER_ADDRESS) return RENDER_ADDRESS;
  const address = new URL(url);
  address.hostname = NAME_HERE;
  return address.origin;
}
