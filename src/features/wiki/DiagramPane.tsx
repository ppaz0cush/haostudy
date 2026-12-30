import { Ellipsis, Layers, Link2, Pencil, StickyNote, Trash2, Unlink } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useWiki } from '@/data';
import {
  diagramsOf,
  layersOf,
  wikiLink,
  type Diagram,
  type DiagramLayer,
  type Id,
  type Section,
} from '@/domain';
import { createBoxNote, createDiagram } from '@/features/documents';
import {
  DrawingOnPage,
  LinkBar,
  type DrawingHandle,
  type DrawingMode,
  type DrawnSelection,
  type SelectedShapes,
  type TakenShapes,
} from '@/features/drawings';
import { copyLink, openTab, routes, useFollowLink, type ArticlePlace } from '@/navigation';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { nameOfBoxLink, openBoxLinkPicker } from './box-links';
import { BoxNotePanel } from './BoxNotePanel';
import { removeDiagram, renameDiagram } from './diagram-actions';
import { pasteIntoDiagram } from './pasted-notes';
import { LayerTabs } from './LayerTabs';
import { useLayerViews } from './wiki-view';

const MODES = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
] as const;

interface DiagramPaneProps {
  articleId: Id;
  diagram: Diagram;
  layer: DiagramLayer;
  boxId: string | null;
  noteId: Id | null;
  sections: readonly Section[];
  /** Goes to another place in this article. */
  onGo: (place: ArticlePlace) => void;
  /** Shows a section of the text. */
  onRead: (blockId: Id) => void;
  /** The parts of the bar that belong to the page. */
  leading: ReactNode;
  trailing: ReactNode;
}

/** A diagram with its layers, and the note of the box that was opened. */
export function DiagramPane({
  articleId,
  diagram,
  layer,
  boxId,
  noteId,
  sections,
  onGo,
  onRead,
  leading,
  trailing,
}: DiagramPaneProps) {
  const layers = layersOf(useWiki((state) => state.layers).values(), diagram.id);
  const here = { diagramId: diagram.id, layerId: layer.id };
  /** Shapes on their way to another layer. */
  const [moving, setMoving] = useState<{ layerId: Id; shapes: TakenShapes } | null>(null);
  return (
    <div className="flex min-h-0 flex-1">
      <LayerCanvas
        key={layer.id}
        articleId={articleId}
        layer={layer}
        otherLayers={layers.filter(({ id }) => id !== layer.id)}
        arriving={moving?.layerId === layer.id ? moving.shapes : null}
        onArrived={() => setMoving(null)}
        onCopyTo={(layerId, shapes) => {
          setMoving({ layerId, shapes });
          onGo({ diagramId: diagram.id, layerId });
        }}
        boxId={boxId}
        sections={sections}
        onNote={(id) => onGo({ ...here, noteId: id })}
        onRead={onRead}
        renderHeader={(mode) => (
          <>
            <Bar
              articleId={articleId}
              diagram={diagram}
              mode={mode}
              leading={leading}
              trailing={trailing}
              onGo={onGo}
            />
            <LayerTabs
              articleId={articleId}
              diagramId={diagram.id}
              layers={layers}
              currentId={layer.id}
              onChoose={(layerId) => onGo({ diagramId: diagram.id, layerId })}
            />
          </>
        )}
      />
      {noteId && <BoxNotePanel key={noteId} id={noteId} onClose={() => onGo(here)} />}
    </div>
  );
}

interface BarProps {
  articleId: Id;
  diagram: Diagram;
  mode: DrawingMode | null;
  leading: ReactNode;
  trailing: ReactNode;
  onGo: (place: ArticlePlace) => void;
}

function Bar({ articleId, diagram, mode, leading, trailing, onGo }: BarProps) {
  const [isRenaming, setRenaming] = useState(false);
  const { id, name } = diagram;
  const entries = (): MenuEntry[] => {
    const { boxNotes, diagrams } = useWiki.getState();
    const notes = [...boxNotes.values()]
      .filter(({ diagramId }) => diagramId === id)
      .toSorted((a, b) => a.title.localeCompare(b.title));
    const others = diagramsOf(diagrams.values(), articleId).filter((other) => other.id !== id);
    return [
      { label: 'Rename diagram', icon: Pencil, onSelect: () => setRenaming(true) },
      copyLink(routes.article(articleId, { diagramId: id })),
      {
        label: 'New diagram',
        onSelect: () => onGo({ diagramId: createDiagram(articleId).id }),
      },
      ...(others.length > 0
        ? [
            {
              type: 'submenu' as const,
              label: 'Other diagrams',
              items: others.map((other) => ({
                label: other.name,
                onSelect: () => onGo({ diagramId: other.id }),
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
                label: note.title.trim() || 'Untitled note',
                onSelect: () => onGo({ diagramId: id, noteId: note.id }),
              })),
            },
          ]
        : []),
      { type: 'separator' },
      {
        label: 'Delete diagram',
        icon: Trash2,
        danger: true,
        onSelect: () => void removeDiagram(diagram, () => onGo({})),
      },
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
            onCommit={(next) => renameDiagram(id, next)}
            onDone={() => setRenaming(false)}
          />
        ) : (
          <h2
            title={name}
            onDoubleClick={() => setRenaming(true)}
            className="truncate font-medium text-fg-muted"
          >
            {name}
          </h2>
        )}
      </div>
      {mode && (
        <Segmented
          label="Mode"
          value={mode.isEditing || mode.isChanging ? 'edit' : 'view'}
          options={MODES}
          onValueChange={(value) => mode.setEditing(value === 'edit')}
        />
      )}
      <IconButton
        icon={Ellipsis}
        label="Diagram actions"
        onClick={(event) => openMenu(event.currentTarget, entries())}
      />
      {trailing}
    </div>
  );
}

interface LayerCanvasProps {
  articleId: Id;
  layer: DiagramLayer;
  otherLayers: readonly DiagramLayer[];
  arriving: TakenShapes | null;
  onArrived: () => void;
  onCopyTo: (layerId: Id, shapes: TakenShapes) => void;
  boxId: string | null;
  sections: readonly Section[];
  onNote: (id: Id) => void;
  onRead: (blockId: Id) => void;
  renderHeader: (mode: DrawingMode | null) => ReactNode;
}

function LayerCanvas({
  articleId,
  layer,
  otherLayers,
  arriving,
  onArrived,
  onCopyTo,
  boxId,
  sections,
  onNote,
  onRead,
  renderHeader,
}: LayerCanvasProps) {
  const canvas = useRef<DrawingHandle>(null);
  const area = useRef<HTMLDivElement>(null);
  const follow = useFollowLink();
  const [view] = useState(() => useLayerViews.getState().byLayer[layer.id]);
  const rememberView = useDebouncedCallback(
    (next: { x: number; y: number; zoom: number }) =>
      useLayerViews.setState(({ byLayer }) => ({ byLayer: { ...byLayer, [layer.id]: next } })),
    UI.viewportSaveDelay,
    { isInput: false },
  );

  const open = (href: string, elementId?: string, event = { ctrlKey: false, metaKey: false }) => {
    const link = wikiLink(href);
    if (link && (event.ctrlKey || event.metaKey)) return openTab(href);
    if (link?.type === 'note') {
      onNote(link.id);
      if (elementId) canvas.current?.reveal(elementId);
    } else if (link?.id === articleId && link.blockId) onRead(link.blockId);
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
      { articleId, sections, onChosen: (link) => setLink(shapes, link) },
    );
  };

  return (
    <div ref={area} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <DrawingOnPage
        key={layer.drawingId}
        id={layer.drawingId}
        view={view}
        onView={rememberView.call}
        nameOfLink={(href) => nameOfBoxLink(href, sections, articleId)}
        focusId={boxId}
        arriving={arriving}
        onArrived={onArrived}
        onPasteLinks={(links) => pasteIntoDiagram(links, layer.diagramId)}
        onLink={(href, event, elementId) => open(href, elementId, event)}
        onLinkKey={choose}
        // The store of the Wiki notices by itself what was drawn.
        onDrawn={() => {}}
        handle={canvas}
        renderHeader={renderHeader}
        renderSelection={(selection) => (
          <BoxBar
            selection={selection}
            nameOf={(href) => nameOfBoxLink(href, sections, articleId)}
            place={{ articleId, diagramId: layer.diagramId, layerId: layer.id }}
            otherLayers={otherLayers}
            onCopyTo={({ ids }, layerId) => {
              const shapes = canvas.current?.take(ids);
              if (shapes) onCopyTo(layerId, shapes);
            }}
            onAddNote={(shapes) => {
              const note = createBoxNote(layer.diagramId, shapes.words);
              canvas.current?.setLink(shapes.ids, routes.note(note.id));
              onNote(note.id);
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
  place: { articleId: Id; diagramId: Id; layerId: Id };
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
  place,
  otherLayers,
  onCopyTo,
  onAddNote,
  onOpen,
  onUnlink,
  onChoose,
}: BoxBarProps) {
  // So that its names are current.
  useWiki();
  const { shapes, box } = selection;
  const { link, ids } = shapes;
  const latest = useRef(selection);
  useEffect(() => {
    latest.current = selection;
  });
  const { articleId, diagramId, layerId } = place;
  const [boxId] = ids;
  return (
    <LinkBar box={box}>
      {link ? (
        <>
          <Button
            size="sm"
            variant="ghost"
            icon={wikiLink(link)?.type === 'note' ? StickyNote : Link2}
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
            copyLink(routes.article(articleId, { diagramId, layerId, boxId })),
            ...(otherLayers.length > 0
              ? [
                  {
                    type: 'submenu' as const,
                    label: 'Copy to layer',
                    icon: Layers,
                    items: otherLayers.map(({ id, name }) => ({
                      label: name,
                      onSelect: () => onCopyTo(latest.current.shapes, id),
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
