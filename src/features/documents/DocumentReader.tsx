import { Fragment, type ReactNode } from 'react';
import {
  cellContent,
  DRAWING_BLOCK,
  inlineToText,
  isTable,
  type DocBlock,
  type DocInline,
} from '@/domain';
import { DrawingView } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { AttachmentImage } from './AttachmentImage';
import { CodeView } from './CodeView';
import { useFollowLink } from './document-links';

/**
 * Shows a document without an editor. It renders in a fraction of the time, which is what makes
 * reading many documents on one page and revealing answers instant.
 */
export function DocumentReader({
  blocks,
  className,
}: {
  blocks: readonly DocBlock[];
  className?: string;
}) {
  return (
    <div className={cn('doc', className)}>
      <Blocks blocks={blocks} />
    </div>
  );
}

const LISTS: Record<string, 'ul' | 'ol'> = {
  bulletListItem: 'ul',
  toggleListItem: 'ul',
  checkListItem: 'ul',
  numberedListItem: 'ol',
};

function Blocks({ blocks }: { blocks: readonly DocBlock[] }) {
  const result: ReactNode[] = [];
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index]!;
    const List = LISTS[block.type];
    if (!List) {
      result.push(<Block key={block.id} block={block} />);
      continue;
    }
    // Neighboring items of the same kind form one list.
    const items = [block];
    while (blocks[index + 1]?.type === block.type) items.push(blocks[++index]!);
    result.push(
      <List key={block.id} data-kind={block.type}>
        {items.map((item) => (
          <li
            key={item.id}
            data-checked={item.type === 'checkListItem' ? Boolean(item.props.checked) : undefined}
          >
            <Inline content={item.content} />
            {item.children.length > 0 && <Blocks blocks={item.children} />}
          </li>
        ))}
      </List>,
    );
  }
  return result;
}

function Block({ block }: { block: DocBlock }) {
  const { type, props, content, children } = block;
  const nested = children.length > 0 && (
    <div className="pl-6">
      <Blocks blocks={children} />
    </div>
  );
  if (isTable(content)) {
    const headerRows = content.headerRows ?? 0;
    return (
      <div className="doc-table">
        <table>
          <tbody>
            {content.rows.map((row, rowIndex) => {
              const Cell = rowIndex < headerRows ? 'th' : 'td';
              return (
                <tr key={rowIndex}>
                  {row.cells.map((cell, cellIndex) => (
                    <Cell key={cellIndex}>
                      <Inline content={cellContent(cell)} />
                    </Cell>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  switch (type) {
    case 'heading': {
      const Heading = `h${Math.min(6, Number(props.level ?? 1) + 1)}` as 'h2';
      return (
        <>
          <Heading data-level={props.level}>
            <Inline content={content} />
          </Heading>
          {nested}
        </>
      );
    }
    case 'codeBlock':
      return (
        <CodeView code={inlineToText(content ?? [])} language={String(props.language ?? 'text')} />
      );
    case 'image':
      return (
        <AttachmentImage
          url={String(props.url ?? '')}
          caption={String(props.caption || props.name || '')}
          width={typeof props.previewWidth === 'number' ? props.previewWidth : undefined}
        />
      );
    case DRAWING_BLOCK: {
      const caption = String(props.caption ?? '');
      return (
        <figure className="doc-drawing">
          <DrawingView
            id={String(props.drawingId ?? '')}
            caption={caption}
            width={typeof props.width === 'number' ? props.width : undefined}
          />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }
    case 'divider':
      return <hr />;
    case 'quote':
      return (
        <blockquote>
          <Inline content={content} />
          {nested}
        </blockquote>
      );
    default:
      return (
        <>
          <p>
            <Inline content={content} />
          </p>
          {nested}
        </>
      );
  }
}

function Inline({ content }: { content: DocBlock['content'] }) {
  const follow = useFollowLink();
  if (!Array.isArray(content)) return null;
  return content.map((item, index) =>
    item.type === 'link' ? (
      <a
        key={index}
        href={item.href}
        onClick={(event) => {
          event.preventDefault();
          follow(item.href, event);
        }}
      >
        <Inline content={item.content} />
      </a>
    ) : (
      <Fragment key={index}>{styled(item)}</Fragment>
    ),
  );
}

function styled({ text, styles }: Extract<DocInline, { type: 'text' }>): ReactNode {
  let result: ReactNode = text;
  if (styles.code) result = <code>{result}</code>;
  if (styles.bold) result = <strong>{result}</strong>;
  if (styles.italic) result = <em>{result}</em>;
  if (styles.underline) result = <u>{result}</u>;
  if (styles.strike) result = <s>{result}</s>;
  const { textColor, backgroundColor } = styles;
  if (
    (textColor && textColor !== 'default') ||
    (backgroundColor && backgroundColor !== 'default')
  ) {
    result = (
      <span data-text-color={textColor} data-background-color={backgroundColor}>
        {result}
      </span>
    );
  }
  return result;
}
