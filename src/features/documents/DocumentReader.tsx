import { createContext, use, type ComponentProps, type ReactNode } from 'react';
import { resolveAttachmentUrl } from '@/data';
import type { DocBlock, Id } from '@/domain';
import { DrawingView } from '@/features/drawings';
import { AppLink } from '@/navigation';
import { useResolvedTheme } from '@/shared/preferences';
import { TextLinkContext } from '@/shared/ui/TextLink';
import { PAGE_BLOCKS } from './page-blocks';
import { PluggedBlock } from './PluggedBlock';
import { Reader } from './Reader';
import { ReaderPartsContext } from './reader-parts';
import { TextPlaceContext } from './text-place';

/**
 * Shows a document without an editor. It renders in a fraction of the time, which is what makes
 * reading many documents on one page and revealing answers instant.
 */
export function DocumentReader({
  renderDrawing,
  ...text
}: ComponentProps<typeof Reader> & {
  /** For an earlier version: a drawing that has looked different then. */
  renderDrawing?: DrawingAsItWas;
}) {
  const theme = useResolvedTheme();
  return (
    <TextLinkContext value={AppLink}>
      <ReaderPartsContext
        value={{ addressOf: resolveAttachmentUrl, Drawing: ReadDrawing, renderPlugged, theme }}
      >
        <AsItWasContext value={renderDrawing}>
          <Reader {...text} />
        </AsItWasContext>
      </ReaderPartsContext>
    </TextLinkContext>
  );
}

type DrawingAsItWas = (id: Id) => ReactNode | undefined;
const AsItWasContext = createContext<DrawingAsItWas | undefined>(undefined);

/** An earlier version of a page belongs to nobody, so nothing of it can be changed. */
function ReadDrawing(props: { id: Id; caption: string; width: number | undefined }) {
  const pageOf = use(TextPlaceContext)?.ownerId;
  const asItWas = use(AsItWasContext)?.(props.id);
  return asItWas ?? <DrawingView {...props} pageOf={pageOf} isReadOnly={!pageOf} />;
}

const renderPlugged = ({ id, type, props }: DocBlock) =>
  PAGE_BLOCKS.find(type) && (
    <PluggedBlock id={type} blockId={id} props={props} onChange={null} onRemove={null} />
  );
