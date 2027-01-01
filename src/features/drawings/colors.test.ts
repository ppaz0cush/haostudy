import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { COLORS } from '@/domain';
import { TONES } from './colors';

it('has the same colors in a stored picture as on the page', () => {
  const css = readFileSync(new URL('../../shared/styles/tokens.css', import.meta.url), 'utf8');
  const onPages = COLORS.map((name) => {
    const [, chroma, hue] = new RegExp(`--${name}: oklch\\(\\S+ (\\S+) (\\S+)\\)`).exec(css)!;
    return [name, [Number(hue), Number(chroma)]];
  });
  expect(Object.fromEntries(onPages)).toEqual(TONES);
});
