import type { DocBlock } from '../entities/document';

export const CALLOUT_BLOCK = 'callout';

/** The five kinds of GitHub, so that everything that knows its Markdown knows ours. */
export const CALLOUT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

/** What a callout is when nobody has said it. Must stay the same, because stored callouts may not mention it. */
export const DEFAULT_CALLOUT: CalloutKind = 'note';

export const calloutKind = (props: DocBlock['props']): CalloutKind =>
  CALLOUT_KINDS.find((kind) => kind === props.kind) ?? DEFAULT_CALLOUT;

/** What the signs say that Notion puts in front of a callout: an emoji, or an icon of its own. */
const SIGNS: Readonly<Record<CalloutKind, string>> = {
  note: 'ℹ 📝 📖 🔎 🔍 info info-alternate note',
  tip: '💡 ✅ ✔ 👍 🎯 light-bulb lightbulb check checkmark',
  important: '📌 ❗ ‼ ⭐ 🔑 pin star key',
  warning: '⚠ 🚧 warning construction',
  caution: '🚨 🛑 ⛔ 🚫 ❌ alert no-entry stop',
};

/** `sign` is an emoji or an address such as "/icons/warning_red.svg". */
export function calloutOfSign(sign: string): CalloutKind | undefined {
  const name = /([a-z-]+)(?:_[a-z]+)?\.svg/.exec(sign)?.[1] ?? sign.replace('\uFE0F', '');
  return CALLOUT_KINDS.find((kind) => SIGNS[kind].split(' ').includes(name));
}
