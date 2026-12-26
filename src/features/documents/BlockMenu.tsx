import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import {
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { PenTool } from 'lucide-react';
import { DRAWING_BLOCK } from '@/domain';
import { createEmptyDrawing, openDrawing } from '@/features/drawings';
import type { DocumentEditor } from './editor-schema';
import { isMentioning } from './MentionMenu';

/** BlockNote's block menu with an entry for drawings. */
export function BlockMenu({ editor }: { editor: DocumentEditor }) {
  const drawing: DefaultReactSuggestionItem = {
    title: 'Drawing',
    subtext: 'Boxes, arrows and text',
    aliases: ['whiteboard', 'excalidraw', 'diagram', 'canvas', 'sketch'],
    group: 'Media',
    icon: <PenTool size={18} />,
    onItemClick: () => {
      const drawingId = createEmptyDrawing();
      insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
      openDrawing(drawingId);
    },
  };
  return (
    <SuggestionMenuController
      triggerCharacter="/"
      shouldOpen={() => !isMentioning(editor)}
      getItems={async (query) => {
        const items = getDefaultReactSlashMenuItems(editor);
        // Entries of one group must stay together.
        const position = items.findIndex(({ group }) => group === drawing.group);
        return filterSuggestionItems(items.toSpliced(position, 0, drawing), query);
      }}
    />
  );
}
