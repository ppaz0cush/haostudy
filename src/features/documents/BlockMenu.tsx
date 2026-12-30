import {
  getDefaultSlashMenuItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import { SuggestionMenuController, type SuggestionMenuProps } from '@blocknote/react';
import type { Transaction } from '@tiptap/pm/state';
import { LayoutTemplate } from 'lucide-react';
import { useNavigate } from 'react-router';
import { homeOf, selectTemplates, useEntities } from '@/data';
import {
  DIAGRAM_BLOCK,
  DRAWING_BLOCK,
  sectionsOf,
  sectionWith,
  type Id,
  type Template,
} from '@/domain';
import { createEmptyDrawing, openDrawing } from '@/features/drawings';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { MENU_ITEM, MENU_LABEL, MENU_POPUP } from '@/shared/ui/menu-look';
import { BLOCK_GROUPS, EMOJI, findBlockTypes, type BlockType } from './block-types';
import { createDiagram } from './diagrams';
import { fromEditor, type DocumentEditor } from './editor-schema';
import { insertTemplate } from './insert-template';
import { isMentioning, startsWord } from './MentionMenu';

interface Entry extends BlockType {
  /** Shown above the first one of its group. */
  group?: string;
  template?: Template;
}

function sectionAtCursor(editor: DocumentEditor): string | undefined {
  const blocks = fromEditor(editor.document);
  return sectionWith(blocks, sectionsOf(blocks), editor.getTextCursorPosition().block.id)?.text;
}

/** What "/" offers: everything in groups, or what fits to the letters behind it. */
export function BlockMenu({ editor, ownerId }: { editor: DocumentEditor; ownerId: Id }) {
  const navigate = useNavigate();
  const addDiagram = () => {
    const homeId = homeOf(ownerId);
    const { id: diagramId, ownerType } = createDiagram(homeId, sectionAtCursor(editor));
    insertOrUpdateBlockForSlashMenu(editor, { type: DIAGRAM_BLOCK, props: { diagramId } });
    if (ownerType === 'article') void navigate(routes.article(homeId, { diagramId }));
  };
  const templates = useEntities(selectTemplates).map((template) => ({
    label: template.name,
    icon: LayoutTemplate,
    type: 'template',
    aliases: ['template'],
    template,
  }));
  return (
    <SuggestionMenuController<(query: string) => Promise<Entry[]>>
      triggerCharacter="/"
      shouldOpen={(tr) => !isMentioning(editor) && startsWord(tr) && !isAfterMethod(tr)}
      getItems={async (query) =>
        query
          ? findBlockTypes(query, templates)
          : BLOCK_GROUPS.toSpliced(-1, 0, { name: 'Templates', types: templates }).flatMap(
              ({ name, types }) =>
                types.map((type, index) => (index === 0 ? { ...type, group: name } : type)),
            )
      }
      suggestionMenuComponent={Menu}
      onItemClick={(entry) => insert(editor, entry, addDiagram)}
    />
  );
}

/** “GET /files” is an address of an API, and answers to design problems are full of them. */
const isAfterMethod = ({ selection: { $from } }: Pick<Transaction, 'selection'>): boolean =>
  /\b(GET|POST|PUT|PATCH|DELETE)\s$/.test($from.parent.textBetween(0, $from.parentOffset));

/** These open something or have content from the start, which the editor knows best. */
const BY_EDITOR = ['table', 'image', 'file', 'video', 'audio', EMOJI];

function insert(
  editor: DocumentEditor,
  { type, props, template }: Entry,
  onDiagram: () => void,
): void {
  if (template) {
    void insertTemplate(editor, template);
  } else if (BY_EDITOR.includes(type)) {
    getDefaultSlashMenuItems(editor)
      .find(({ key }) => key === type)
      ?.onItemClick();
  } else if (type === DRAWING_BLOCK) {
    const drawingId = createEmptyDrawing();
    insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
    openDrawing(drawingId);
  } else if (type === DIAGRAM_BLOCK) {
    onDiagram();
  } else {
    insertOrUpdateBlockForSlashMenu(editor, { type, props } as never);
  }
}

/** The editor keeps the focus and refers to the entries by these ids. */
function Menu({ items, selectedIndex, onItemClick }: SuggestionMenuProps<Entry>) {
  return (
    <div
      id="bn-suggestion-menu"
      role="listbox"
      aria-label="Blocks"
      className={cn(MENU_POPUP, 'w-64')}
    >
      {items.map((entry, index) => {
        const { label, icon: Icon, hint, group, template } = entry;
        const isSelected = index === selectedIndex;
        return (
          <div key={template?.id ?? label}>
            {group && <div className={MENU_LABEL}>{group}</div>}
            <div
              id={`bn-suggestion-menu-item-${index}`}
              role="option"
              aria-selected={isSelected}
              ref={isSelected ? showInMenu : undefined}
              // The cursor stays in the text.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onItemClick?.(entry)}
              className={cn(MENU_ITEM, 'hover:bg-active', isSelected && 'bg-active')}
            >
              <Icon size={14} aria-hidden className="shrink-0 text-fg-muted" />
              <span className="flex-1 truncate">{label}</span>
              {hint && <span className="pl-3 text-xs text-fg-faint">{hint}</span>}
            </div>
          </div>
        );
      })}
      {items.length === 0 && <div className={MENU_LABEL}>No block with this name</div>}
    </div>
  );
}

const showInMenu = (entry: HTMLElement | null) => entry?.scrollIntoView({ block: 'nearest' });
