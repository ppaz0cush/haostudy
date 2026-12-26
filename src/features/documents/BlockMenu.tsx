import {
  getDefaultSlashMenuItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import { SuggestionMenuController, type SuggestionMenuProps } from '@blocknote/react';
import { DRAWING_BLOCK } from '@/domain';
import { createEmptyDrawing, openDrawing } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { MENU_ITEM, MENU_LABEL, MENU_POPUP } from '@/shared/ui/menu-look';
import { BLOCK_GROUPS, EMOJI, findBlockTypes, type BlockType } from './block-types';
import type { DocumentEditor } from './editor-schema';
import { isMentioning, startsWord } from './MentionMenu';

interface Entry extends BlockType {
  /** Shown above the first one of its group. */
  group?: string;
}

/** What "/" offers: everything in groups, or what fits to the letters behind it. */
export function BlockMenu({ editor }: { editor: DocumentEditor }) {
  return (
    <SuggestionMenuController<(query: string) => Promise<Entry[]>>
      triggerCharacter="/"
      shouldOpen={(tr) => !isMentioning(editor) && startsWord(tr)}
      getItems={async (query) =>
        query
          ? findBlockTypes(query)
          : BLOCK_GROUPS.flatMap(({ name, types }) =>
              types.map((type, index) => (index === 0 ? { ...type, group: name } : type)),
            )
      }
      suggestionMenuComponent={Menu}
      onItemClick={(entry) => insert(editor, entry)}
    />
  );
}

/** These open something or have content from the start, which the editor knows best. */
const BY_EDITOR = ['table', 'image', 'file', 'video', 'audio', EMOJI];

function insert(editor: DocumentEditor, { type, props }: BlockType): void {
  if (BY_EDITOR.includes(type)) {
    getDefaultSlashMenuItems(editor)
      .find(({ key }) => key === type)
      ?.onItemClick();
  } else if (type === DRAWING_BLOCK) {
    const drawingId = createEmptyDrawing();
    insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
    openDrawing(drawingId);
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
        const { label, icon: Icon, hint, group } = entry;
        const isSelected = index === selectedIndex;
        return (
          <div key={label}>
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
