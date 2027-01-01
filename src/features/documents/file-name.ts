import type { DocBlock } from '@/domain';

/** The name under which a file is shown and saved. */
export const fileName = ({ type, props }: DocBlock): string =>
  String(props.name || props.caption || `The ${type}`);
