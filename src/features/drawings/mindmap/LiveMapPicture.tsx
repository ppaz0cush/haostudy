import { PAGE_COLORS } from '../colors';
import type { LivePictureProps } from '../engine';
import { openFromSign } from '../nodes/Signs';
import { MapPicture } from './MapPicture';
import { useKnowledge } from '../use-knowledge';

/** On a page, with what its concepts are called now. */
export const LiveMapPicture = (props: LivePictureProps) => (
  <MapPicture {...props} knowledge={useKnowledge()} colors={PAGE_COLORS} onOpen={openFromSign} />
);
