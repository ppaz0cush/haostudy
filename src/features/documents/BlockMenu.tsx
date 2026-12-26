import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import {
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  type DefaultReactSuggestionItem,
} from '@blocknote/react';
import { LayoutTemplate, PenTool } from 'lucide-react';
import { selectTemplates, useEntities } from '@/data';
import { DRAWING_BLOCK } from '@/domain';
import { createEmptyDrawing, openDrawing } from '@/features/drawings';
import type { DocumentEditor } from './editor-schema';
import { insertTemplate } from './insert-template';
import { isMentioning } from './MentionMenu';

/** BlockNote's block menu with entries for drawings and for the templates of the user. */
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
  const templates = useEntities(selectTemplates).map((template) => ({
    title: template.name,
    aliases: ['template'],
    group: 'Templates',
    icon: <LayoutTemplate size={18} />,
    onItemClick: () => void insertTemplate(editor, template),
  }));
  return (
    <SuggestionMenuController
      triggerCharacter="/"
      shouldOpen={() => !isMentioning(editor)}
      getItems={async (query) => {
        const items = getDefaultReactSlashMenuItems(editor);
        // Entries of one group must stay together.
        const position = items.findIndex(({ group }) => group === drawing.group);
        return filterSuggestionItems(
          [...items.toSpliced(position, 0, drawing), ...templates],
          query,
        );
      }}
    />
  );
}
