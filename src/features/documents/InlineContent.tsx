import { Fragment, type ReactNode } from 'react';
import { groupByNote, type DocBlock, type DocInline, type DocText } from '@/domain';
import { colors } from './block-look';
import { NotedText } from './ReaderNotes';
import { TextLink } from '@/shared/ui/TextLink';

/** The text of a block with its links and formatting. */
export function InlineContent({ content }: { content: DocBlock['content'] }) {
  if (!Array.isArray(content)) return null;
  return groupByNote(content).map(({ note, content: words }, index) =>
    note ? (
      <NotedText key={index} note={note}>
        <Words content={words} isNoted />
      </NotedText>
    ) : (
      <Words key={index} content={words} />
    ),
  );
}

function Words({ content, isNoted }: { content: readonly DocInline[]; isNoted?: boolean }) {
  return content.map((item, index) => {
    switch (item.type) {
      case 'text':
        return <Fragment key={index}>{styled(item)}</Fragment>;
      case 'link':
        return (
          <TextLink key={index} href={item.href}>
            {isNoted ? (
              <Words content={item.content} isNoted />
            ) : (
              <InlineContent content={item.content} />
            )}
          </TextLink>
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
