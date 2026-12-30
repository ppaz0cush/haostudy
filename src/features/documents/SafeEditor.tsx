import { useEffect, useEffectEvent } from 'react';
import { BLOCK_KINDS, DIAGRAM_BLOCK, unknownContent, type BlockKind } from '@/domain';
import { IS_WIKI } from '@/shared/config/space';
import { BlockEditor, type BlockEditorProps } from './BlockEditor';
import { DocumentReader } from './DocumentReader';

/** Only articles have diagrams. */
const KINDS: Readonly<Record<string, BlockKind>> = IS_WIKI
  ? { ...BLOCK_KINDS, [DIAGRAM_BLOCK]: { content: 'none', props: { diagramId: 'text' } } }
  : BLOCK_KINDS;

const names = new Intl.ListFormat('en-GB');

/**
 * The editor, or the reader if the document contains something that the editor does not know. That
 * may also arrive from another tab while the editor is open; what was typed is saved then as always
 * when the editor closes.
 */
export default function SafeEditor(props: BlockEditorProps) {
  const blocks = props.stored ?? [];
  const unknown = unknownContent(blocks, KINDS);
  if (unknown.length === 0) return <BlockEditor {...props} />;
  return (
    <>
      <GiveKeyboardBack take={props.takeTyped} />
      <p role="status" className="mb-2 rounded-md bg-hover px-2.5 py-1.5 text-fg-muted">
        This document contains {names.format(unknown.map((name) => `“${name}”`))}, which this
        version of HaoStudy does not know. It stays as it is, because it can only be edited in the
        version that wrote it.
      </p>
      <DocumentReader blocks={blocks} />
    </>
  );
}

/** Nobody can write here, so the shortcuts work again. */
function GiveKeyboardBack({ take }: { take: () => string }) {
  const giveBack = useEffectEvent(take);
  useEffect(() => void giveBack(), []);
  return null;
}
