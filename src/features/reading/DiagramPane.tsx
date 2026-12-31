import { Ellipsis, Layers, Link2, Pencil, StickyNote, Trash2, Unlink } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  addBoxNotes,
  diagramsIn,
  noteLink,
  noteOfLink,
  renameDiagram,
  visibleDiagrams,
  type BoxNote,
  type Diagram,
  type DiagramLayer,
  type DocBlock,
  type Id,
} from '@/domain';
import {
  DrawingOnPage,
  LinkBar,
  type DrawingHandle,
  type DrawnSelection,
  type SelectedShapes,
  type TakenShapes,
} from '@/features/drawings';
import { copyLink, linkTarget, useFollowLink } from '@/navigation';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { Button, IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { nameOfBoxLink, openBoxLinkPicker } from './box-links';
import { BoxNotePanel, nameOfNote } from './BoxNotePanel';
import { pasteIntoDiagram, rememberNotes } from './copied-notes';
import { removeDiagram } from './diagram-actions';
import { LayerTabs } from './LayerTabs';
import { useIsEditing, useLayerViews } from './reading-view';
import type { Go, TextAccess } from './text-access';

interface DiagramPaneProps {
  text: TextAccess;
  diagram: Diagram;
  layer: DiagramLayer;
  note: BoxNote | undefined;
  /** The box of the drawing that is shown in the middle. */
  boxId: string | null;
  onGo: Go;
  /** Shows a section of the text. */
  onRead: (blockId: Id) => void;
  /** Leaves the diagram. */
  onLeave: () => void;
  onDrawn: () => void;
  /** The parts of the bar that belong to the page. */
  leading?: ReactNode;
  trailing: ReactNode;
}

/** A diagram with its layers, and the note of the box that was opened. */
export function DiagramPane({
  text,
  diagram,
  layer,
  note,
  boxId,
  onGo,
  onRead,
  onLeave,
  onDrawn,
  leading,
  trailing,
}: DiagramPaneProps) {
  const isEditing = useIsEditing() && text.change !== null;
  const canvas = useRef<DrawingHandle>(null);
  const [renaming, setRenaming] = useState<Id | null>(null);
  /** Shapes on their way to another layer. */
  const [moving, setMoving] = useState<{ layerId: Id; shapes: TakenShapes } | null>(null);
  return (
    <div className="flex min-h-0 flex-1">
      <LayerCanvas
        key={layer.blockId}
        canvas={canvas}
        text={text}
        diagram={diagram}
        layer={layer}
        isEditing={isEditing}
        arriving={moving?.layerId === layer.blockId ? moving.shapes : null}
        onArrived={() => setMoving(null)}
        onCopyTo={(layerId, shapes) => {
          setMoving({ layerId, shapes });
          onGo(layerId);
        }}
        boxId={boxId}
        onGo={onGo}
        onRead={onRead}
        onDrawn={onDrawn}
        header={
          <>
            <Bar
              text={text}
              diagram={diagram}
              isEditing={isEditing}
              leading={leading}
              trailing={trailing}
              onGo={onGo}
              onLeave={onLeave}
            />
            <LayerTabs
              text={text}
              diagram={diagram}
              isEditing={isEditing}
              currentId={layer.blockId}
              onChoose={onGo}
              renaming={renaming}
              onRename={setRenaming}
            />
          </>
        }
      />
      {note && (
        <BoxNotePanel
          key={note.blockId}
          text={text}
          note={note}
          isEditing={isEditing}
          onClose={() => {
            onGo(layer.blockId);
            // To go on with drawing.
            canvas.current?.focus();
          }}
        />
      )}
    </div>
  );
}

interface BarProps extends Pick<
  DiagramPaneProps,
  'text' | 'diagram' | 'onGo' | 'onLeave' | 'leading' | 'trailing'
> {
  isEditing: boolean;
}

function Bar({ text, diagram, isEditing, leading, trailing, onGo, onLeave }: BarProps) {
  const [isRenaming, setRenaming] = useState(false);
  const { id, name } = diagram;
  const entries = (): MenuEntry[] => {
    const notes = diagram.notes.toSorted((a, b) => a.title.localeCompare(b.title));
    const others = visibleDiagrams(text.blocks).filter((other) => other.id !== id);
    return [
      ...(isEditing
        ? [{ label: 'Rename diagram', icon: Pencil, onSelect: () => setRenaming(true) }]
        : []),
      ...(text.addressOf ? [copyLink(text.addressOf(id))] : []),
      ...(others.length > 0
        ? [
            {
              type: 'submenu' as const,
              label: 'Other diagrams',
              items: others.map((other) => ({
                label: other.name || 'Diagram',
                onSelect: () => onGo(other.id),
              })),
            },
          ]
        : []),
      ...(notes.length > 0
        ? [
            {
              type: 'submenu' as const,
              label: 'Notes of boxes',
              icon: StickyNote,
              items: notes.map((note) => ({
                label: nameOfNote(note),
                onSelect: () => onGo(note.blockId),
              })),
            },
          ]
        : []),
      ...(isEditing
        ? [
            { type: 'separator' as const },
            {
              label: 'Delete diagram',
              icon: Trash2,
              danger: true,
              onSelect: () => void removeDiagram(text, diagram, onLeave),
            },
          ]
        : []),
    ];
  };
  return (
    <div className="flex min-h-11 shrink-0 items-center gap-2 px-3 py-1">
      {leading}
      <div className="min-w-0 flex-1">
        {isRenaming ? (
          <InlineEdit
            label="Name of the diagram"
            value={name}
            required
            autoFocus
            onCommit={(next) =>
              text.change?.('Rename diagram', (blocks) => renameDiagram(blocks, id, next))
            }
            onDone={() => setRenaming(false)}
          />
        ) : (
          <h2
            title={name}
            onDoubleClick={() => isEditing && setRenaming(true)}
            className="truncate font-medium"
          >
            {name || 'Diagram'}
          </h2>
        )}
      </div>
      <IconButton
        icon={Ellipsis}
        label="Diagram actions"
        onClick={(event) => openMenu(event.currentTarget, entries())}
      />
      {trailing}
    </div>
  );
}

const findNote = (blocks: readonly DocBlock[], key: string): Id | undefined =>
  diagramsIn(blocks)
    .flatMap(({ notes }) => notes)
    .find((note) => note.key === key)?.blockId;

interface LayerCanvasProps extends Pick<
  DiagramPaneProps,
  'text' | 'diagram' | 'layer' | 'boxId' | 'onGo' | 'onRead' | 'onDrawn'
> {
  canvas: RefObject<DrawingHandle | null>;
  isEditing: boolean;
  arriving: TakenShapes | null;
  onArrived: () => void;
  onCopyTo: (layerId: Id, shapes: TakenShapes) => void;
  header: ReactNode;
}

function LayerCanvas({
  canvas,
  text,
  diagram,
  layer,
  isEditing,
  arriving,
  onArrived,
  onCopyTo,
  boxId,
  onGo,
  onRead,
  onDrawn,
  header,
}: LayerCanvasProps) {
  const area = useRef<HTMLDivElement>(null);
  const follow = useFollowLink();
  const { blockId: layerId } = layer;
  const [view] = useState(() => useLayerViews.getState().byLayer[layerId]);
  const rememberView = useDebouncedCallback(
    (next: { x: number; y: number; zoom: number }) =>
      useLayerViews.setState(({ byLayer }) => ({ byLayer: { ...byLayer, [layerId]: next } })),
    UI.viewportSaveDelay,
    { isInput: false },
  );

  const open = (href: string, elementId?: string, event = { ctrlKey: false, metaKey: false }) => {
    const key = noteOfLink(href);
    if (key) {
      const note = diagram.notes.find((one) => one.key === key);
      if (!note) toast({ title: 'This note no longer exists' });
      else onGo(note.blockId);
      if (elementId) canvas.current?.reveal(elementId);
      return;
    }
    const target = linkTarget(href);
    const isHere = target?.id === text.ownerId && target.blockId !== undefined;
    if (isHere && !event.ctrlKey && !event.metaKey) onRead(target.blockId!);
    else follow(href, event);
  };
  const setLink = ({ ids }: SelectedShapes, link: string | null) => {
    canvas.current?.setLink(ids, link);
    canvas.current?.focus();
  };
  const choose = ({ shapes, box }: DrawnSelection) => {
    const { left = 0, top = 0 } = area.current?.getBoundingClientRect() ?? {};
    openBoxLinkPicker(
      { x: left + Math.max(8, box.left), y: top + Math.max(8, box.bottom + 8) },
      { text, diagram, onChosen: (link) => setLink(shapes, link) },
    );
  };

  return (
    <div
      ref={area}
      onCopyCapture={() => rememberNotes(diagram)}
      onCutCapture={() => rememberNotes(diagram)}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <DrawingOnPage
        key={layer.drawingId}
        id={layer.drawingId}
        view={view}
        onView={rememberView.call}
        nameOfLink={(href) => nameOfBoxLink(href, text, diagram)}
        focusId={boxId}
        arriving={arriving}
        onArrived={onArrived}
        onPasteLinks={(links) => pasteIntoDiagram(links, text, diagram)}
        onLink={(href, event, elementId) => open(href, elementId, event)}
        onLinkKey={choose}
        onDrawn={onDrawn}
        handle={canvas}
        renderHeader={() => header}
        wantsEditing={isEditing}
        renderSelection={(selection) => (
          <BoxBar
            selection={selection}
            nameOf={(href) => nameOfBoxLink(href, text, diagram)}
            address={text.addressOf?.(layerId, selection.shapes.ids[0])}
            otherLayers={diagram.layers.filter(({ blockId }) => blockId !== layerId)}
            onCopyTo={({ ids }, otherId) => {
              const shapes = canvas.current?.take(ids);
              if (shapes) onCopyTo(otherId, shapes);
            }}
            onAddNote={(shapes) => {
              // The words of the box are the first title of its note.
              const note = { key: crypto.randomUUID(), title: shapes.words, blocks: [] };
              let blockId: Id | undefined;
              text.change?.('Add note', (blocks) => {
                const next = addBoxNotes(blocks, diagram.id, [note]);
                blockId = findNote(next, note.key);
                return next;
              });
              if (!blockId) return;
              canvas.current?.setLink(shapes.ids, noteLink(note.key));
              onGo(blockId);
              if (shapes.ids[0]) canvas.current?.reveal(shapes.ids[0]);
            }}
            onOpen={(shapes, link) => open(link, shapes.ids[0])}
            onUnlink={(shapes) => setLink(shapes, null)}
            onChoose={choose}
          />
        )}
      />
    </div>
  );
}

interface BoxBarProps {
  selection: DrawnSelection;
  nameOf: (href: string) => string | null;
  /** Of what is selected. */
  address: string | undefined;
  otherLayers: readonly DiagramLayer[];
  onCopyTo: (shapes: SelectedShapes, layerId: Id) => void;
  onAddNote: (shapes: SelectedShapes) => void;
  onOpen: (shapes: SelectedShapes, link: string) => void;
  onUnlink: (shapes: SelectedShapes) => void;
  onChoose: (selection: DrawnSelection) => void;
}

/** What can be done with the boxes that are selected. */
function BoxBar({
  selection,
  nameOf,
  address,
  otherLayers,
  onCopyTo,
  onAddNote,
  onOpen,
  onUnlink,
  onChoose,
}: BoxBarProps) {
  const { shapes, box } = selection;
  const { link } = shapes;
  const latest = useRef(selection);
  useEffect(() => {
    latest.current = selection;
  });
  return (
    <LinkBar box={box}>
      {link ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            icon={noteOfLink(link) ? StickyNote : Link2}
            className="min-w-0"
            onClick={() => onOpen(shapes, link)}
          >
            <span className="truncate">{nameOf(link) ?? link}</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onChoose(latest.current)}>
            Change
          </Button>
          <IconButton
            size="sm"
            icon={Unlink}
            label="Remove link"
            onClick={() => onUnlink(shapes)}
          />
        </>
      ) : (
        <>
          <Button size="sm" variant="ghost" icon={StickyNote} onClick={() => onAddNote(shapes)}>
            Add note
          </Button>
          <Button size="sm" variant="ghost" icon={Link2} onClick={() => onChoose(latest.current)}>
            Link to…
          </Button>
        </>
      )}
      <IconButton
        size="sm"
        icon={Ellipsis}
        label="More for this selection"
        onClick={(event) =>
          openMenu(event.currentTarget, [
            ...(address ? [copyLink(address)] : []),
            ...(otherLayers.length > 0
              ? [
                  {
                    type: 'submenu' as const,
                    label: 'Copy to layer',
                    icon: Layers,
                    items: otherLayers.map(({ blockId, name }) => ({
                      label: name,
                      onSelect: () => onCopyTo(latest.current.shapes, blockId),
                    })),
                  },
                ]
              : []),
          ])
        }
      />
    </LinkBar>
  );
}
