import {
  Lightbulb,
  BookText,
  LayoutTemplate,
  MessageCircleQuestion,
  type LucideIcon,
} from 'lucide-react';
import { createDocument, createDrawing, createNewConcept, transact } from '@/data';
import {
  documentIdFor,
  drawingBlock,
  IDEA_TYPE_ID,
  QUESTION_TYPE_ID,
  TEMPLATE_TYPE_ID,
  updateConcepts,
  WIKI_TYPE_ID,
  type DocBlock,
  type Id,
  type Space,
} from '@/domain';
import { OFFERED_DRAWINGS, type DrawingKind } from '@/features/drawings';
import { setEditing } from '@/features/reading';
import { openConcept } from '@/navigation';
import { askForName } from './ask-for-name';
import { noteJustCreated } from './just-created';
import type { NewConceptGiven, NewEntry } from './new-entries';

interface EntryOfType {
  typeId: Id;
  label: string;
  icon: LucideIcon;
  spaces?: readonly Space[];
}

/** A concept of this type: its name, Enter, and he goes on writing on its page beside the table. */
const entryOfType = ({ typeId, label, ...rest }: EntryOfType): NewEntry => ({
  ...rest,
  id: typeId,
  label,
  async start(anchor, given) {
    const title = await askForName(anchor, `Name of the new ${label.toLowerCase()}`);
    if (!title) return;
    const { id } = transact({ label: `Create ${label.toLowerCase()}` }, (tx) =>
      createNewConcept(tx, { ...given, title, typeId }),
    );
    noteJustCreated(id);
    openConcept(id);
  },
});

/** A concept with an empty drawing on its page, which opens at once. */
const entryOfDrawing = (kind: DrawingKind): NewEntry => ({
  id: `drawing:${kind.format}`,
  label: kind.label,
  icon: kind.icon,
  async start(anchor, given) {
    const title = await askForName(anchor, `Name of the new ${kind.label.toLowerCase()}`);
    if (!title) return;
    const [id, drawingId] = createWithDrawing(title, kind, given);
    setEditing(true);
    openConcept(id, { show: 'full', drawingId });
  },
});

function createWithDrawing(title: string, kind: DrawingKind, given: NewConceptGiven): [Id, Id] {
  // First, so that the page never leads to nothing.
  const drawingId = createDrawing(kind.empty);
  const { id } = transact({ label: `Create ${kind.label.toLowerCase()}` }, (tx) => {
    const concept = createNewConcept(tx, { ...given, title, typeId: given.typeId ?? IDEA_TYPE_ID });
    updateConcepts(tx, [concept.id], { documentId: documentIdFor(concept.id) });
    return concept;
  });
  // With a line to write in below it.
  const line: DocBlock = {
    id: crypto.randomUUID(),
    type: 'paragraph',
    props: {},
    content: [],
    children: [],
  };
  createDocument(id, [drawingBlock(drawingId), line]);
  return [id, drawingId];
}

/** For “+ New”, in this order. */
export const ownEntries: readonly NewEntry[] = [
  entryOfType({ typeId: IDEA_TYPE_ID, label: 'Idea', icon: Lightbulb }),
  entryOfType({
    typeId: QUESTION_TYPE_ID,
    label: 'Question',
    icon: MessageCircleQuestion,
    spaces: ['tech'],
  }),
  entryOfType({ typeId: WIKI_TYPE_ID, label: 'Wiki', icon: BookText }),
  ...OFFERED_DRAWINGS.map(entryOfDrawing),
  entryOfType({ typeId: TEMPLATE_TYPE_ID, label: 'Template', icon: LayoutTemplate }),
];
