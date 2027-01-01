import {
  getDefaultSlashMenuItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import { SuggestionMenuController, type SuggestionMenuProps } from '@blocknote/react';
import type { Transaction } from '@tiptap/pm/state';
import { LayoutTemplate } from 'lucide-react';
import { use } from 'react';
import { createDrawing, useEntities } from '@/data';
import {
  createDiagramBlock,
  DIAGRAM_BLOCK,
  diagramsIn,
  DRAWING_BLOCK,
  freeName,
  readDiagram,
  type DrawingContent,
  type Id,
} from '@/domain';
import {
  createEmptyDrawing,
  createMindmap,
  OFFERED_DRAWINGS,
  openDrawing,
} from '@/features/drawings';
import { IS_NEW } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { reasonOf } from '@/shared/lib/format';
import { isEditable } from '@/shared/shortcuts';
import { MENU_ITEM, MENU_LABEL, MENU_POPUP } from '@/shared/ui/menu-look';
import { toast } from '@/shared/ui/toast';
import { BLOCK_GROUPS, EMOJI, findBlockTypes, MINDMAP, type BlockType } from './block-types';
import { fromEditor, toEditor, type DocumentEditor } from './editor-schema';
import { insertTemplate } from './insert-template';
import { isMentioning, startsWord } from './MentionMenu';
import { openDiagram, TextPlaceContext } from './open-diagram';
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

/** In Tech and Life, each kind of drawing has an entry of its own, and there are no diagrams any more. */
const DRAWN: readonly BlockType[] = IS_NEW
  ? OFFERED_DRAWINGS.map(({ format, label, icon, aliases }) => ({
      type: `${DRAWING_BLOCK}:${format}`,
      label,
      icon,
      aliases: ['drawing', ...aliases],
    }))
  : [];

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

/** It begins with one empty layer. */
function newDiagram(editor: DocumentEditor) {
  const taken = diagramsIn(fromEditor(editor.document)).map(({ name }) => name);
  return createDiagramBlock(freeName('Diagram', taken), createEmptyDrawing());
}

/** What "/" offers: everything in groups, or what fits to the letters behind it. */
export function BlockMenu({
  editor,
  steps,
  onInserted,
}: {
  editor: DocumentEditor;
  steps: TextSteps;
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
  const addDrawing = (empty: DrawingContent) => {
    const drawingId = createDrawing(empty);
    insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
    onInserted();
    openDrawing(drawingId, place?.ownerId);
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
        const kind = OFFERED_DRAWINGS.find(
          ({ format }) => entry.type === `${DRAWING_BLOCK}:${format}`,
        );
        if (kind) addDrawing(kind.empty);
        else insert(editor, entry, { steps, pageOf: place?.ownerId ?? null, addDiagram });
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
  { steps, pageOf, addDiagram }: { steps: TextSteps; pageOf: Id | null; addDiagram: () => void },
): void {
  const plugged = PAGE_BLOCKS.find(type);
  if (plugged) {
    if (pageOf) void insertPlugged(editor, plugged, { steps, pageOf });
  } else if (template) {
    void insertTemplate(editor, template, { steps, pageOf });
  } else if (BY_EDITOR.includes(type)) {
    getDefaultSlashMenuItems(editor)
      .find(({ key }) => key === type)
      ?.onItemClick();
  } else if (type === MINDMAP) {
    const drawingId = createMindmap();
    insertOrUpdateBlockForSlashMenu(editor, { type: DRAWING_BLOCK, props: { drawingId } });
    openDrawing(drawingId);
  } else if (type === DIAGRAM_BLOCK) {
    addDiagram();
  } else {
    insertOrUpdateBlockForSlashMenu(editor, { type, props } as never);
  }
}

async function insertPlugged(
  editor: DocumentEditor,
  { id: type, label, begin, props: nothing }: PageBlock,
  { steps, pageOf }: { steps: TextSteps; pageOf: Id },
): Promise<void> {
  try {
    const beginning = await begin(pageOf);
    // The user may have left the page meanwhile.
    if (!editor.domElement) return;
    if (beginning) {
      steps.putBlock(beginning.label, (tx, contents) => {
        const props = { ...nothing, ...beginning.make(tx, contents) };
        return { id: crypto.randomUUID(), type, props, children: [] };
      });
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
