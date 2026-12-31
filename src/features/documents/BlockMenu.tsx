import {
  getDefaultSlashMenuItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import { SuggestionMenuController, type SuggestionMenuProps } from '@blocknote/react';
import type { Transaction } from '@tiptap/pm/state';
import { LayoutTemplate } from 'lucide-react';
import { use } from 'react';
import { selectTemplates, useEntities } from '@/data';
import {
  createDiagramBlock,
  DIAGRAM_BLOCK,
  diagramsIn,
  DRAWING_BLOCK,
  freeName,
  readDiagram,
  sectionsOf,
  sectionWith,
  type Template,
} from '@/domain';
import { createEmptyDrawing, createMindmap, openDrawing } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { MENU_ITEM, MENU_LABEL, MENU_POPUP } from '@/shared/ui/menu-look';
import { BLOCK_GROUPS, EMOJI, findBlockTypes, MINDMAP, type BlockType } from './block-types';
import { fromEditor, toEditor, type DocumentEditor } from './editor-schema';
import { insertTemplate } from './insert-template';
import { isMentioning, startsWord } from './MentionMenu';
import { openDiagram, TextPlaceContext } from './open-diagram';

interface Entry extends BlockType {
  /** Shown above the first one of its group. */
  group?: string;
  template?: Template;
}

/** It is called like the section that it is made for, and begins with one empty layer. */
function newDiagram(editor: DocumentEditor) {
  const blocks = fromEditor(editor.document);
  const { id } = editor.getTextCursorPosition().block;
  const section = sectionWith(blocks, sectionsOf(blocks), id)?.text;
  const taken = diagramsIn(blocks).map(({ name }) => name);
  return createDiagramBlock(freeName(section || 'Diagram', taken), createEmptyDrawing());
}

/** What "/" offers: everything in groups, or what fits to the letters behind it. */
export function BlockMenu({
  editor,
  onInserted,
}: {
  editor: DocumentEditor;
  /** Stores the text, before something opens that is a part of it. */
  onInserted: () => void;
}) {
  const place = use(TextPlaceContext);
  const addDiagram = () => {
    const diagram = newDiagram(editor);
    const [packed] = toEditor([diagram]);
    const { id } = insertOrUpdateBlockForSlashMenu(editor, {
      type: packed!.type,
      props: packed!.props,
    } as never);
    onInserted();
    openDiagram(place, readDiagram({ ...diagram, id }));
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
  } else if (type === DRAWING_BLOCK || type === MINDMAP) {
    const drawingId = type === MINDMAP ? createMindmap() : createEmptyDrawing();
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
