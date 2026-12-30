import {
  ArrowDown,
  ArrowUp,
  IndentDecrease,
  IndentIncrease,
  Pencil,
  Plus,
  Trash2,
  Workflow,
} from 'lucide-react';
import {
  changeWiki,
  changeWikiText,
  createDocument,
  getCachedDocument,
  undoWikiHandle,
  useWiki,
} from '@/data';
import {
  addDiagramTo,
  addSection,
  moveSection,
  nestSection,
  patch,
  removeSection,
  renameHeading,
  type Article,
  type Diagram,
  type DocBlock,
  type Id,
  type Section,
} from '@/domain';
import { createDiagram } from '@/features/documents';
import { copyLink, routes, type ArticlePlace } from '@/navigation';
import type { MenuEntry } from '@/shared/ui/menu-types';
import { toast } from '@/shared/ui/toast';

const textOf = (articleId: Id) => useWiki.getState().articles.get(articleId)?.documentId ?? null;

type Edit = (blocks: readonly DocBlock[]) => readonly DocBlock[];

function change(articleId: Id, label: string, edit: Edit): void {
  const documentId = textOf(articleId);
  if (documentId) changeWikiText(label, documentId, edit);
}

export const renameSection = (articleId: Id, headingId: Id, text: string): void =>
  change(articleId, 'Rename heading', (blocks) => renameHeading(blocks, headingId, text));

/** Returns the new heading. The first one of an article begins its text. */
export function createSection(articleId: Id, behindId: Id | null, text: string): Id {
  let created = '';
  const add: Edit = (blocks) => {
    const { blocks: next, headingId } = addSection(blocks, behindId, text);
    created = headingId;
    return next;
  };
  if (textOf(articleId)) change(articleId, 'Add section', add);
  else {
    const documentId = createDocument(articleId, [...add([])]);
    changeWiki(null, (tx) => patch(tx, 'articles', articleId, { documentId }));
  }
  return created;
}

interface SectionMenuOptions {
  article: Article;
  section: Section;
  isEditing: boolean;
  /** Diagrams that no place in the text shows. */
  hidden: readonly Diagram[];
  onRename: () => void;
  onAdd: () => void;
  onGo: (place: ArticlePlace) => void;
}

export function sectionMenu({
  article: { id, documentId },
  section: { blockId, text },
  isEditing,
  hidden,
  onRename,
  onAdd,
  onGo,
}: SectionMenuOptions): MenuEntry[] {
  const link = copyLink(routes.article(id, { blockId }));
  if (!isEditing) return [link];
  const blocks = (documentId && getCachedDocument(documentId)?.blocks) || [];
  const step = (label: string, icon: MenuIcon, edit: Edit) => ({
    label,
    icon,
    disabled: edit(blocks) === blocks,
    onSelect: () => change(id, label, edit),
  });
  const show = (diagramId: Id) => {
    change(id, 'Add diagram', (now) => addDiagramTo(now, blockId, diagramId));
    onGo({ diagramId });
  };
  const createHere = () => show(createDiagram(id, text).id);
  return [
    { label: 'Rename', icon: Pencil, onSelect: onRename },
    { label: 'New section below', icon: Plus, onSelect: onAdd },
    hidden.length === 0
      ? { label: 'Add diagram', icon: Workflow, onSelect: createHere }
      : {
          type: 'submenu',
          label: 'Add diagram',
          icon: Workflow,
          items: [
            { label: 'New diagram', onSelect: createHere },
            { type: 'separator' },
            ...hidden.map((diagram) => ({
              label: diagram.name,
              onSelect: () => show(diagram.id),
            })),
          ],
        },
    { type: 'separator' },
    step('Move up', ArrowUp, (now) => moveSection(now, blockId, -1)),
    step('Move down', ArrowDown, (now) => moveSection(now, blockId, 1)),
    step('Move in', IndentIncrease, (now) => nestSection(now, blockId, 1)),
    step('Move out', IndentDecrease, (now) => nestSection(now, blockId, -1)),
    { type: 'separator' },
    link,
    {
      label: 'Delete section',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        change(id, 'Delete section', (now) => removeSection(now, blockId));
        toast({
          title: `Deleted “${text}” with its text`,
          action: { label: 'Undo', onClick: undoWikiHandle() },
        });
      },
    },
  ];
}
type MenuIcon = typeof Pencil;
