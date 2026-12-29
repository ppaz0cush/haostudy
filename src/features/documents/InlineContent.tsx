import { Fragment, type ReactNode } from 'react';
import type { DocBlock, DocInline, DocText } from '@/domain';
import { colors } from './block-look';
import { hrefOf, useFollowLink } from '@/navigation';

/** The text of a block with its links and formatting. */
export function InlineContent({ content }: { content: DocBlock['content'] }) {
  const follow = useFollowLink();
  if (!Array.isArray(content)) return null;
  return content.map((item, index) => {
    switch (item.type) {
      case 'text':
        return <Fragment key={index}>{styled(item)}</Fragment>;
      case 'link':
        return (
          <a
            key={index}
            href={hrefOf(item.href)}
            onClick={(event) => {
              event.preventDefault();
              follow(item.href, event);
            }}
          >
            <InlineContent content={item.content} />
          </a>
        );
      default:
        return <UnknownContent key={index} item={item} />;
    }
  });
}

/** Written by a newer version of the app. */
function UnknownContent({ item }: { item: { type: string; content?: DocInline[] } }) {
  return (
    <>
      <span className="doc-unknown-name">“{item.type}”</span>
      {item.content && (
        <>
          {' '}
          <InlineContent content={item.content} />
        </>
      )}
    </>
  );
}

function styled({ text, styles }: DocText): ReactNode {
  let result: ReactNode = text;
  if (styles.code) result = <code>{result}</code>;
  if (styles.bold) result = <strong>{result}</strong>;
  if (styles.italic) result = <em>{result}</em>;
  if (styles.underline) result = <u>{result}</u>;
  if (styles.strike) result = <s>{result}</s>;
  const look = colors(styles);
  return Object.keys(look).length > 0 ? <span style={look}>{result}</span> : result;
}
