import { PAGE_COLORS } from '../colors';
import type { LivePictureProps } from '../engine';
import { openFromSign } from '../nodes/Signs';
import { GraphSvg } from './GraphSvg';
import { useKnowledge } from '../use-knowledge';

/** On a page, with what its concepts are called now. Its signs can be used at once. */
export function GraphPicture(props: LivePictureProps) {
  return (
    <GraphSvg {...props} knowledge={useKnowledge()} colors={PAGE_COLORS} onOpen={openFromSign} />
  );
}
