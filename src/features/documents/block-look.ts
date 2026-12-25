import type { CSSProperties } from 'react';
import type { DocBlock } from '@/domain';

type Props = DocBlock['props'];

const isSet = (value: Props[string]) => value !== undefined && value !== '' && value !== 'default';

/**
 * The colors that text, a block or a table cell was given. A name that `document.css` does not
 * define has no effect, as in the editor.
 */
export const colors = ({ textColor, backgroundColor }: Props): CSSProperties => ({
  ...(isSet(textColor) && { color: `var(--doc-text-${textColor})` }),
  ...(isSet(backgroundColor) && { backgroundColor: `var(--doc-mark-${backgroundColor})` }),
});

export const alignment = ({ textAlignment }: Props): CSSProperties =>
  isSet(textAlignment) && textAlignment !== 'left'
    ? { textAlign: textAlignment as CSSProperties['textAlign'] }
    : {};

/** The same for something narrower than the text, such as an image with its caption. */
export const position = (props: Props): CSSProperties => ({
  ...alignment(props),
  ...(props.textAlignment === 'center' && { marginInline: 'auto' }),
  ...(props.textAlignment === 'right' && { marginInline: 'auto 0' }),
});
