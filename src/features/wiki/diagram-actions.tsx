import { ArrowLeft, ArrowRight, Copy, Pencil, Trash2 } from 'lucide-react';
import { changeWiki, copyDrawing, undoWikiHandle, useWiki } from '@/data';
import {
  addBoxNote,
  addDiagram,
  addLayer,
  articleTitle,
  deleteDiagram,
  deleteLayer,
  diagramsOf,
  freeName,
  layersOf,
  moveLayer,
  nowIso,
  patch,
  type BoxNote,
  type Diagram,
  type DiagramLayer,
  type Id,
} from '@/domain';
import { createEmptyDrawing } from '@/features/drawings';
import { copyLink, routes } from '@/navigation';
import { reasonOf } from '@/shared/lib/format';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

const undoable = (title: string) =>
  toast({ title, action: { label: 'Undo', onClick: undoWikiHandle() } });

/** Adds a diagram with one empty layer to an article. */
export function createDiagram(articleId: Id): Diagram {
  const { articles, diagrams } = useWiki.getState();
  const article = articles.get(articleId);
  const taken = diagramsOf(diagrams.values(), articleId).map(({ name }) => name);
  const drawingId = createEmptyDrawing();
  return changeWiki('Add diagram', (tx) =>
    addDiagram(tx, {
      now: nowIso(),
      ownerType: 'article',
      ownerId: articleId,
      name: freeName(article?.title.trim() ? articleTitle(article) : 'Diagram', taken),
      drawingId,
    }),
  );
}

export const renameDiagram = (id: Id, name: string): void =>
  changeWiki('Rename diagram', (tx) => patch(tx, 'diagrams', id, { name }));

export async function removeDiagram({ id, name }: Diagram, onDeleted: () => void): Promise<void> {
  const isSure = await confirm({
    title: `Delete the diagram “${name}”?`,
    description: 'All of its layers and the notes of its boxes are deleted with it.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!isSure) return;
  onDeleted();
  changeWiki('Delete diagram', (tx) => deleteDiagram(tx, id));
  undoable(`Deleted the diagram “${name}”`);
}

const layerNames = (diagramId: Id): string[] =>
  layersOf(useWiki.getState().layers.values(), diagramId).map(({ name }) => name);

/** A new layer starts empty. */
export function createLayer(diagramId: Id): DiagramLayer {
  const drawingId = createEmptyDrawing();
  const name = freeName('Layer', layerNames(diagramId));
  return changeWiki('Add layer', (tx) =>
    addLayer(tx, { now: nowIso(), diagramId, drawingId, name }),
  );
}

/** Its boxes lead to the same notes. */
async function duplicateLayer(
  layer: DiagramLayer,
  onDuplicated: (layer: DiagramLayer) => void,
): Promise<void> {
  try {
    const drawingId = await copyDrawing(layer.drawingId);
    const { diagramId, id: behindId } = layer;
    onDuplicated(
      changeWiki('Duplicate layer', (tx) =>
        addLayer(tx, {
          now: nowIso(),
          diagramId,
          drawingId,
          name: freeName(`${layer.name} 2`, layerNames(diagramId)),
          behindId,
        }),
      ),
    );
  } catch (error) {
    toast({ title: 'The layer could not be duplicated', description: reasonOf(error) });
  }
}

interface LayerMenuOptions {
  layer: DiagramLayer;
  layers: readonly DiagramLayer[];
  articleId: Id;
  onRename: () => void;
  onDuplicated: (layer: DiagramLayer) => void;
  onDeleted: () => void;
}

export function layerMenu({
  layer,
  layers,
  articleId,
  onRename,
  onDuplicated,
  onDeleted,
}: LayerMenuOptions): MenuEntry[] {
  const { id, name, diagramId } = layer;
  const index = layers.findIndex((other) => other.id === id);
  const move = (by: number) => changeWiki('Move layer', (tx) => moveLayer(tx, id, by));
  return [
    { label: 'Rename', icon: Pencil, onSelect: onRename },
    {
      label: 'Duplicate layer',
      icon: Copy,
      onSelect: () => void duplicateLayer(layer, onDuplicated),
    },
    {
      label: 'Move left',
      icon: ArrowLeft,
      disabled: index === 0,
      onSelect: () => move(-1),
    },
    {
      label: 'Move right',
      icon: ArrowRight,
      disabled: index === layers.length - 1,
      onSelect: () => move(1),
    },
    copyLink(routes.article(articleId, { diagramId, layerId: id })),
    { type: 'separator' },
    {
      label: 'Delete layer',
      icon: Trash2,
      danger: true,
      // A diagram has something to show at any time.
      disabled: layers.length < 2,
      onSelect: () => {
        onDeleted();
        changeWiki('Delete layer', (tx) => deleteLayer(tx, id));
        undoable(`Deleted the layer “${name}”`);
      },
    },
  ];
}

/** The words of the box are the first title of its note. */
export const createBoxNote = (diagramId: Id, title: string): BoxNote =>
  changeWiki('Add note', (tx) =>
    addBoxNote(tx, { now: nowIso(), diagramId, title, documentId: null }),
  );
