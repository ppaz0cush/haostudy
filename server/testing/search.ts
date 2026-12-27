import { env } from 'cloudflare:workers';
import { prepareTexts } from '../search/texts';

/** Asks until nothing is missing, as the app does. */
export async function prepareAllTexts(): Promise<void> {
  while (!(await prepareTexts(env.DB)));
}
