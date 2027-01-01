import {
  getDefaultSlashMenuItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import { SuggestionMenuController, type SuggestionMenuProps } from '@blocknote/react';
import { insertColumnList } from '@blocknote/xl-multi-column';
import type { Transaction } from '@tiptap/pm/state';
import { LayoutTemplate } from 'lucide-react';
import { createDrawing, useEntities, type Contents } from '@/data';
import { COLUMN_LIST, DRAWING_BLOCK, type DocBlock, type Id, type Tx } from '@/domain';
import { DRAWING_KINDS, openDrawing, type DrawingKind } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { isEditable } from '@/shared/shortcuts';
import { MENU_ITEM, MENU_LABEL, MENU_POPUP } from '@/shared/ui/menu-look';
import { toast } from '@/shared/ui/toast';
import { BLOCK_GROUPS, EMOJI, findBlockTypes, type BlockType } from './block-types';
import type { DocumentEditor } from './editor-schema';
import { insertTemplate } from './insert-template';
import { isMentioning, startsWord } from './MentionMenu';
import { PAGE_BLOCKS, type PageBlock } from './page-blocks';
import { selectStartingTexts, type StartingText } from './starting-texts';
import type { TextSteps } from './text-steps';

interface Entry extends BlockType {
  /** Shown above the first one of its group. */
  group?: string;
  template?: StartingText;
}

/** What other features bring. */
const pluggedTypes = (): BlockType[] =>
  PAGE_BLOCKS.all().map(({ id, label, icon, aliases }) => ({ type: id, label, icon, aliases }));

/** Each kind of drawing has an entry of its own. */
const DRAWN: readonly BlockType[] = DRAWING_KINDS.map(({ format, label, icon, aliases }) => ({
  type: `${DRAWING_BLOCK}:${format}`,
  label,
  icon,
  aliases: ['drawing', ...aliases],
}));

/** All of them, in groups. */
const allGroups = (templates: readonly Entry[]) =>
  BLOCK_GROUPS.toSpliced(-1, 0, { name: 'Templates', types: templates }).map(({ name, types }) => ({
    name,
    types:
      name === 'Blocks'
        ? [...types, ...pluggedTypes()]
        : name === 'Media'
          ? [...DRAWN, ...types]
          : types,
  }));

/** What "/" offers: everything in groups, or what fits to the letters behind it. */
export function BlockMenu({
  editor,
  ownerId,
  steps,
  onInserted,
}: {
  editor: DocumentEditor;
  ownerId: Id;
  steps: TextSteps;
  /** Stores the text, before something opens that is a part of it. */
  onInserted: () => void;
}) {
  const addDrawing = ({ begin }: DrawingKind) => {
    const name = useEntities.getState().concepts.get(ownerId)?.title ?? '';
    const drawingId = createDrawing(begin(name));
    insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
    onInserted();
    openDrawing(drawingId, ownerId);
  };
  const templates = useEntities(selectStartingTexts).map((template) => ({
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
          ? findBlockTypes(query, [...DRAWN, ...pluggedTypes(), ...templates])
          : allGroups(templates).flatMap(({ name, types }) =>
              types.map((type, index) => (index === 0 ? { ...type, group: name } : type)),
            )
      }
      suggestionMenuComponent={Menu}
      onItemClick={(entry) => {
        const kind = DRAWING_KINDS.find(
          ({ format }) => entry.type === `${DRAWING_BLOCK}:${format}`,
        );
        if (kind) addDrawing(kind);
        else insert(editor, entry, { steps, pageOf: ownerId });
      }}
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
  { steps, pageOf }: { steps: TextSteps; pageOf: Id },
): void {
  const plugged = PAGE_BLOCKS.find(type);
  if (plugged) {
    void insertPlugged(editor, plugged, { steps, pageOf });
  } else if (template) {
    void insertTemplate(editor, template, { steps, pageOf });
  } else if (type === COLUMN_LIST) {
    insertColumnList(editor, Number(props?.number));
  } else if (BY_EDITOR.includes(type)) {
    getDefaultSlashMenuItems(editor)
      .find(({ key }) => key === type)
      ?.onItemClick();
  } else {
    insertOrUpdateBlockForSlashMenu(editor, { type, props } as never);
  }
}

async function insertPlugged(
  editor: DocumentEditor,
  { id: type, label, begin, props: nothing }: PageBlock,
  { steps, pageOf }: { steps: TextSteps; pageOf: Id },
): Promise<void> {
  const { block: place } = editor.getTextCursorPosition();
  try {
    const beginning = await begin(pageOf);
    // The user may have left the page meanwhile.
    if (!editor.domElement) return;
    if (beginning) {
      const make = (tx: Tx, contents: Contents): DocBlock => {
        const props = { ...nothing, ...beginning.make(tx, contents) };
        return { id: crypto.randomUUID(), type, props, children: [] };
      };
      steps.putBlock(beginning.label, make, place.id);
    }
    // A popup that has asked for something gives the keyboard back to what had it before the text. Whoever has clicked into another field instead wants to write there.
    setTimeout(() => {
      if (editor.domElement && (beginning || !isEditable(document.activeElement))) editor.focus();
    });
  } catch (error) {
    toast({ title: `“${label}” could not be added`, description: reasonOf(error) });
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
