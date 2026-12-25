import type { ReactNode } from 'react';
import { DRAWING_BLOCK, inlineToText, isTable, type DocBlock } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { alignment, colors } from './block-look';
import { CodeView } from './CodeView';
import { FileView } from './FileView';
import { InlineContent } from './InlineContent';
import { TableView } from './TableView';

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
      <List
        key={block.id}
        data-kind={block.type}
        {...(List === 'ol' && block.props.start && { start: Number(block.props.start) })}
      >
        {items.map((item) => (
          <ListItem key={item.id} item={item} />
        ))}
      </List>,
    );
  }
  return result;
}

function ListItem({ item }: { item: DocBlock }) {
  const { type, props, content, children } = item;
  const isTask = type === 'checkListItem';
  const look = colors(props);
  const mark = look.backgroundColor;
  // The bullet is outside of the item, so the shadow continues the background below it.
  if (mark && !isTask) look.boxShadow = `-1.5em 0 ${mark}`;
  return (
    <li
      data-block={item.id}
      data-checked={isTask ? Boolean(props.checked) : undefined}
      className={mark && 'doc-marked'}
      style={look}
    >
      <div style={alignment(props)}>
        <InlineContent content={content} />
      </div>
      {children.length > 0 && <Blocks blocks={children} />}
    </li>
  );
}

/** The colors of a block apply to what is nested below it, its alignment does not. */
function Block({ block }: { block: DocBlock }) {
  const look = colors(block.props);
  return (
    <div data-block={block.id} className={look.backgroundColor && 'doc-marked'} style={look}>
      <BlockContent block={block} />
      {block.children.length > 0 && (
        <div className="pl-6">
          <Blocks blocks={block.children} />
        </div>
      )}
    </div>
  );
}

function BlockContent({ block }: { block: DocBlock }) {
  const { type, props, content } = block;
  const text = isTable(content) ? (
    <TableView table={content} />
  ) : (
    <InlineContent content={content} />
  );
  switch (type) {
    case 'paragraph':
      return <p style={alignment(props)}>{text}</p>;
    case 'heading': {
      const Heading = `h${Math.min(6, Number(props.level ?? 1) + 1)}` as 'h2';
      return (
        <Heading data-level={props.level} style={alignment(props)}>
          {text}
        </Heading>
      );
    }
    case 'quote':
      return <blockquote style={colors({ textColor: props.textColor })}>{text}</blockquote>;
    case 'table':
      return text;
    case 'codeBlock':
      return (
        <CodeView
          code={isTable(content) ? '' : inlineToText(content ?? [])}
          language={String(props.language ?? 'text')}
        />
      );
    case 'divider':
      return <hr />;
    case 'image':
    case 'video':
    case 'audio':
    case 'file':
      return <FileView block={block} />;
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
    default:
      return (
        <div role="note" className="doc-unknown">
          <p className="doc-unknown-name">“{type}” cannot be shown completely in this version</p>
          {text}
          {props.caption && <p>{props.caption}</p>}
        </div>
      );
  }
}
