import type { ReactNode } from 'react';
import {
  CALLOUT_BLOCK,
  calloutKind,
  COLUMN,
  COLUMN_LIST,
  DRAWING_BLOCK,
  inlineContent,
  inlineToText,
  isFoldable,
  isTable,
  type DocBlock,
} from '@/domain';
import { cn } from '@/shared/lib/cn';
import { alignment, colors } from './block-look';
import { CALLOUT_LOOK } from './callout-look';
import { CodeView } from './CodeView';
import { FileView } from './FileView';
import { FoldedPart, ShowsEverything } from './FoldedPart';
import { InlineContent } from './InlineContent';
import { useReaderParts } from './reader-parts';
import { BlockNotes } from './ReaderNotes';
import { TableView } from './TableView';

/** Shows a text, wherever that is. In the app, use `DocumentReader`. */
export function Reader({
  blocks,
  className,
  showsEverything = false,
}: {
  blocks: readonly DocBlock[];
  className?: string | undefined;
  /** Opens what is folded, for places where a text is looked through. */
  showsEverything?: boolean | undefined;
}) {
  return (
    <ShowsEverything value={showsEverything}>
      <div className={cn('doc', className)}>
        <Blocks blocks={blocks} />
      </div>
    </ShowsEverything>
  );
}

const LISTS: Record<string, 'ul' | 'ol'> = {
  bulletListItem: 'ul',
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
      <BlockNotes block={item} />
      {children.length > 0 && <Blocks blocks={children} />}
    </li>
  );
}

/** The colors of a block apply to what is nested below it, its alignment does not. */
function Block({ block }: { block: DocBlock }) {
  const look = colors(block.props);
  const markedClass = look.backgroundColor && 'doc-marked';
  if (block.type === CALLOUT_BLOCK) return <Callout block={block} />;
  if (block.type === COLUMN_LIST) return <Columns block={block} />;
  if (isFoldable(block)) {
    return (
      <FoldedPart
        id={block.id}
        className={markedClass}
        style={look}
        title={<BlockContent block={block} />}
        aside={<BlockNotes block={block} />}
      >
        <Blocks blocks={block.children} />
      </FoldedPart>
    );
  }
  return (
    <div data-block={block.id} className={markedClass} style={look}>
      <BlockContent block={block} />
      <BlockNotes block={block} />
      {block.children.length > 0 && (
        <div className="pl-6">
          <Blocks blocks={block.children} />
        </div>
      )}
    </div>
  );
}

/** The outer element is what the styles measure: where it is too narrow, the columns stand below each other. */
const Columns = ({ block }: { block: DocBlock }) => (
  <div data-block={block.id} className="doc-columns-room">
    <div className="doc-columns">
      {block.children.map((column) => (
        <div key={column.id} style={{ flexGrow: Number(column.props.width ?? 1) }}>
          <Blocks blocks={column.type === COLUMN ? column.children : [column]} />
        </div>
      ))}
    </div>
  </div>
);

function Callout({ block }: { block: DocBlock }) {
  const { icon: Icon, label, tone } = CALLOUT_LOOK[calloutKind(block.props)];
  const text = inlineContent(block);
  return (
    <div data-block={block.id}>
      <div role="note" aria-label={label} className="doc-callout" data-tone={tone}>
        <span className="doc-callout-icon" title={label}>
          <Icon size={16} aria-hidden />
        </span>
        <div className="min-w-0">
          {/* One that begins with a list has no text of its own. */}
          {(text.length > 0 || block.children.length === 0) && (
            <p>
              <InlineContent content={text} />
            </p>
          )}
          <Blocks blocks={block.children} />
        </div>
      </div>
      <BlockNotes block={block} />
    </div>
  );
}

function BlockContent({ block }: { block: DocBlock }) {
  const { type, props, content } = block;
  const { Drawing, renderPlugged } = useReaderParts();
  const text = isTable(content) ? (
    <TableView table={content} />
  ) : (
    <InlineContent content={content} />
  );
  switch (type) {
    case 'paragraph':
    case 'toggleListItem':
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
    // Without the others it is nothing but what stands in it.
    case COLUMN:
      return null;
    case 'image':
    case 'video':
    case 'audio':
    case 'file':
      return <FileView block={block} />;
    case DRAWING_BLOCK: {
      const { drawingId, caption = '', width } = props;
      return (
        <figure className="doc-drawing">
          <Drawing
            id={String(drawingId ?? '')}
            caption={String(caption)}
            width={typeof width === 'number' ? width : undefined}
          />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }
    default:
      return (
        renderPlugged(block) ?? (
          <div role="note" className="doc-unknown">
            <p className="doc-unknown-name">“{type}” cannot be shown completely in this version</p>
            {text}
            {props.caption && <p>{props.caption}</p>}
          </div>
        )
      );
  }
}
