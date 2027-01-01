import { FIRST_TONE, type ColorName } from '@/domain';

interface Tone {
  solid: string;
  background: string;
  line: string;
  text: string;
}

/** The colors of a mindmap: those of the page, or fixed ones for a picture that is stored. */
export interface Colors {
  background: string;
  raised: string;
  line: string;
  text: string;
  muted: string;
  /** What a mindmap is about, with white words on it. In the app, what has a color needs `data-tone` as well. */
  center: (name: ColorName) => string;
  tone: (name: ColorName) => Tone;
}

const TONE: Tone = {
  solid: 'var(--tone-solid)',
  background: 'var(--tone-bg)',
  line: 'var(--tone-line)',
  text: 'var(--tone-fg)',
};

/** They follow the theme. */
export const PAGE_COLORS: Colors = {
  background: 'var(--bg)',
  raised: 'var(--raised)',
  line: 'var(--line-strong)',
  text: 'var(--fg)',
  muted: 'var(--fg-muted)',
  center: (name) => (name === FIRST_TONE ? 'var(--accent-solid)' : 'var(--tone-strong)'),
  tone: () => TONE,
};

/** Hue and chroma, as in `tokens.css`. */
export const TONES: Record<ColorName, readonly [hue: number, chroma: number]> = {
  gray: [264, 0.018],
  red: [24, 0.165],
  orange: [50, 0.145],
  amber: [82, 0.13],
  green: [150, 0.13],
  teal: [192, 0.1],
  blue: [244, 0.13],
  indigo: [275, 0.14],
  purple: [306, 0.15],
  pink: [352, 0.15],
};

/** As a color that programs outside of a browser know, too. */
function toHex(lightness: number, chroma: number, hue: number): string {
  const angle = (hue * Math.PI) / 180;
  const [a, b] = [chroma * Math.cos(angle), chroma * Math.sin(angle)];
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  const parts = linear.map((value) => {
    const part = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
    return Math.round(255 * Math.min(1, Math.max(0, part)));
  });
  return `#${parts.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/** The light theme of `tokens.css`. */
export const PICTURE_COLORS: Colors = {
  background: '#ffffff',
  raised: '#ffffff',
  line: '#c5c9d2',
  text: toHex(0.25, 0.012, 264),
  muted: toHex(0.46, 0.014, 264),
  center: (name) =>
    name === FIRST_TONE ? toHex(0.53, 0.17, 253) : toHex(0.53, TONES[name][1], TONES[name][0]),
  tone(name) {
    const [hue, chroma] = TONES[name];
    return {
      solid: toHex(0.62, chroma, hue),
      background: toHex(0.95, chroma * 0.24, hue),
      line: toHex(0.82, chroma * 0.55, hue),
      text: toHex(0.42, chroma * 0.8, hue),
    };
  },
};
