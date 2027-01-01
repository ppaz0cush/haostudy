import { createReactBlockSpec } from '@blocknote/react';
import { Copy, CopyPlus } from 'lucide-react';
import { copyDrawing } from '@/data';
import { DRAWING_BLOCK, type Id } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { IconButton } from '@/shared/ui/Button';
import { toast } from '@/shared/ui/toast';
import { ResizablePicture } from './ResizablePicture';

/** A drawing within the text. The block only knows its id; everything else is stored with it. */
export const createDrawingBlock = createReactBlockSpec(
  {
    type: DRAWING_BLOCK,
    content: 'none',
    propSchema: {
      drawingId: { default: '' },
      caption: { default: '' },
      width: { default: undefined, type: 'number' },
    },
  },
  {
    render: ({ block, editor }) => (
      <DrawingBlock
        {...block.props}
        onChange={(props) => editor.updateBlock(block, { props })}
        onDuplicate={(drawingId) => {
          const props = { ...block.props, drawingId };
          editor.insertBlocks([{ type: DRAWING_BLOCK, props }], block, 'after');
        }}
        onCopy={() => copyBlock(editor.blocksToFullHTML([block]), block.props.caption)}
      />
    ),
    // For other programs. Within the app, the drawing itself is copied.
    toExternalHTML: ({ block }) => <p>{block.props.caption || 'Drawing'}</p>,
  },
);

/**
 * Puts a block into the clipboard as if it had been selected and copied. The cursor stays where
 * it is, so pasting right away does not replace the original.
 */
function copyBlock(html: string, text: string): void {
  const write = (event: ClipboardEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    event.clipboardData?.setData('blocknote/html', html);
    event.clipboardData?.setData('text/plain', text || 'Drawing');
  };
  document.addEventListener('copy', write, { capture: true });
  document.execCommand('copy');
  document.removeEventListener('copy', write, { capture: true });
}

export const reportCopyFailure = (error: unknown): void =>
  toast({
    title: 'The drawing could not be copied',
    description: reasonOf(error),
  });

interface DrawingBlockProps {
  drawingId: Id;
  caption: string;
  width?: number | undefined;
  onChange: (props: { caption?: string; width?: number | undefined }) => void;
  onDuplicate: (copyId: Id) => void;
  onCopy: () => void;
}

function DrawingBlock({
  drawingId,
  caption,
  width,
  onChange,
  onDuplicate,
  onCopy,
}: DrawingBlockProps) {
  return (
    <figure className="doc-drawing group/drawing max-w-full" contentEditable={false}>
      <ResizablePicture
        id={drawingId}
        caption={caption}
        width={width}
        label="Drawing width"
        onResized={(next) => onChange({ width: next })}
      >
        <div
          className={cn(
            'absolute right-1.5 flex gap-1 opacity-0 group-focus-within/drawing:opacity-100 group-hover/drawing:opacity-100',
            // The signs of what is drawn stand at upper right corners, and can be used on the page.
            IS_NEW ? 'bottom-1.5' : 'top-1.5',
          )}
        >
          <IconButton
            icon={CopyPlus}
            variant="default"
            label="Duplicate drawing"
            onClick={() => void copyDrawing(drawingId).then(onDuplicate, reportCopyFailure)}
          />
          <IconButton
            icon={Copy}
            variant="default"
            label="Copy drawing"
            onClick={() => {
              onCopy();
              toast({ title: 'Drawing copied', description: 'Paste it into any document.' });
            }}
          />
        </div>
      </ResizablePicture>
      <input
        value={caption}
        onChange={(event) => onChange({ caption: event.target.value })}
        placeholder="Add a caption"
        aria-label="Caption"
        data-empty={!caption}
        className="doc-drawing-caption"
      />
    </figure>
  );
}
