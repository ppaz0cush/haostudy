import type { DocBlock } from '../entities/document';

export const CALLOUT_BLOCK = 'callout';

/** The five kinds of GitHub, so that everything that knows its Markdown knows ours. */
export const CALLOUT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

/** What a callout is when nobody has said it. Must stay the same, because stored callouts may not mention it. */
export const DEFAULT_CALLOUT: CalloutKind = 'note';

export const calloutKind = (props: DocBlock['props']): CalloutKind =>
  CALLOUT_KINDS.find((kind) => kind === props.kind) ?? DEFAULT_CALLOUT;
