import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORS, FORMER_TEXT_COLORS } from '@/domain';

type Rgb = readonly [number, number, number];

const css = readFileSync(new URL('tokens.css', import.meta.url), 'utf8');

const blockOf = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf('}', start));
};

function tokensOf(selector: string): (name: string) => { rgb: Rgb; alpha: number } {
  const block = blockOf(selector);
  return (name) => {
    const value = new RegExp(`--${name}: oklch\\(([^)]+)\\)`).exec(block)?.[1];
    const [lightness, chroma, hue, percent = 100] = (value ?? '').match(/[\d.]+/g)!.map(Number);
    return { rgb: toRgb(lightness!, chroma!, hue!), alpha: percent / 100 };
  };
}

/** From https://bottosson.github.io/posts/oklab, with the gamma of sRGB, in which browsers mix colors. */
function toRgb(lightness: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (linear: number) => {
    const value = Math.min(1, Math.max(0, linear));
    return value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  };
  return [
    encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const mix = (top: { rgb: Rgb; alpha: number }, below: Rgb): Rgb => {
  const channel = (index: 0 | 1 | 2) => top.rgb[index] * top.alpha + below[index] * (1 - top.alpha);
  return [channel(0), channel(1), channel(2)];
};

/** The ratio of the Web Content Accessibility Guidelines. */
function contrast(one: Rgb, other: Rgb): number {
  const luminance = (rgb: Rgb) => {
    const [r, g, b] = rgb.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [dark, light] = [luminance(one), luminance(other)].toSorted((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

const TEXT_COLORS = [...COLORS, ...FORMER_TEXT_COLORS];

/** A color that can be chosen, as letters (`word`) or behind them (`bg`). */
function colorsOf(selector: string): (name: string, part: 'word' | 'bg') => Rgb {
  const block = blockOf(selector);
  const numberIn = (text: string, before: string) =>
    Number(new RegExp(`${before}([\\d.]+)`).exec(text)?.[1]);
  return (name, part) => {
    const [, chroma, hue] = new RegExp(`--${name}: oklch\\([\\d.]+ ([\\d.]+) ([\\d.]+)\\)`).exec(
      css,
    )!;
    const strength = numberIn(block, `--tone-${part}-c: `);
    return toRgb(numberIn(block, `--tone-${part}-l: `), Number(chroma) * strength, Number(hue));
  };
}

describe.each([
  ['light', ':root'],
  ['dark', "[data-theme='dark']"],
])('in the %s theme', (_, selector) => {
  const token = tokensOf(selector);
  const tooWeak = (text: string, layers: readonly string[]) =>
    ['bg', 'panel', 'raised'].flatMap((surface) =>
      layers.flatMap((layer) => {
        const color = mix(token(layer), token(surface).rgb);
        const ratio = contrast(token(text).rgb, color);
        return ratio < 4.5 ? [`${text} on ${surface} with ${layer}: ${ratio.toFixed(2)}`] : [];
      }),
    );

  it('is faint text easy to read, even under the pointer', () => {
    expect(tooWeak('fg-faint', ['hover'])).toEqual([]);
  });

  it('is all other text easy to read, even where something is highlighted or selected', () => {
    expect(tooWeak('fg-muted', ['active', 'accent-soft'])).toEqual([]);
    expect(tooWeak('accent', ['hover', 'accent-soft'])).toEqual([]);
    expect(tooWeak('danger', ['active', 'danger-soft'])).toEqual([]);
  });

  it('can words of a page be read in every color, on every color, in boxes and in tables', () => {
    const color = colorsOf(selector);
    const page = token('bg').rgb;
    const backgrounds: [string, Rgb][] = [
      ['the page', page],
      ['the head of a table', mix(token('hover'), page)],
      ...TEXT_COLORS.map((name): [string, Rgb] => [name, color(name, 'bg')]),
      // As `.doc-callout` in document.css.
      ...TEXT_COLORS.map((name): [string, Rgb] => [
        `a box in ${name}`,
        mix({ rgb: color(name, 'bg'), alpha: 0.65 }, page),
      ]),
    ];
    const letters: [string, Rgb][] = [
      ...['fg', 'fg-muted', 'accent'].map((name): [string, Rgb] => [name, token(name).rgb]),
      ...TEXT_COLORS.map((name): [string, Rgb] => [name, color(name, 'word')]),
    ];
    const weak = letters.flatMap(([text, rgb]) =>
      backgrounds.flatMap(([background, behind]) => {
        const ratio = contrast(rgb, behind);
        return ratio >= 4.5 ? [] : [`${text} on ${background}: ${ratio.toFixed(2)}`];
      }),
    );
    expect(weak).toEqual([]);
  });
});

it('has every color wherever the words of a page are shown', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const places = {
    'document.css': [read('../../features/documents/document.css'), '--doc-text-', '--doc-mark-'],
    'editor-theme.css': [
      read('../../features/documents/editor-theme.css'),
      'var(--doc-text-',
      'var(--doc-mark-',
    ],
    'tools/backup/pages/style.css': [
      read('../../../tools/backup/pages/style.css'),
      '--text-',
      '--mark-',
    ],
  };
  const missing = Object.entries(places).flatMap(([place, [text, ...beginnings]]) =>
    beginnings.flatMap((beginning) =>
      TEXT_COLORS.filter((name) => !text!.includes(`${beginning}${name}`)).map(
        (name) => `${place}: ${beginning}${name}`,
      ),
    ),
  );
  expect(missing).toEqual([]);
});
