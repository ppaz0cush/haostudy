import { File, LayoutTemplate } from 'lucide-react';
import {
  copyText,
  createDocument,
  createNewConcept,
  selectTemplates,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import {
  documentIdFor,
  isEmptyDocument,
  onOneLine,
  updateConcepts,
  type DocBlock,
  type Id,
  type Template,
} from '@/domain';
import { setEditing } from '@/features/reading';
import { subpageActions } from '@/features/subpages';
import { CONCEPT_WORDS } from '@/shared/config/space';
import { reasonOf } from '@/shared/lib/format';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { showConceptTab } from './concept-tab';
import { ConceptQuickAdd } from './ConceptQuickAdd';

interface NewConceptOptions {
  topicIds?: readonly Id[];
  /** The page in Knowledge that it is put on, also when an existing one is chosen. */
  subpageId?: Id | undefined;
  /** Its text and topics are copied into the new one. */
  template?: Template | undefined;
  /** Shows the created or chosen concept. */
  open: (id: Id) => void;
}

let justCreated: Id | null = null;

/** Whether the document that is shown now belongs to a concept that has just been named, so that typing goes on there. */
export const isJustCreated = (id: Id): boolean => id === justCreated;

/** For a concept that was created in another way, right before it is opened. */
export function noteJustCreated(id: Id): void {
  justCreated = id;
  showConceptTab('document');
}

/** Only once: who comes back later, for example with the arrow keys in the table, keeps the keyboard. */
export const forgetJustCreated = (): void => {
  justCreated = null;
};

/** Quick creation from anywhere: name, Enter, and write. Everything else is filled in later. */
export function openNewConcept({
  topicIds = [],
  subpageId,
  template,
  open,
}: NewConceptOptions): void {
  const word = CONCEPT_WORDS.one;
  const subpage = subpageId ? useEntities.getState().subpages.get(subpageId) : undefined;
  const position = { x: window.innerWidth / 2 - 180, y: window.innerHeight * 0.16 };
  openPopover(position, (close) => (
    <ConceptQuickAdd
      placeholder={
        template
          ? `New ${word} from “${onOneLine(template.name)}”`
          : subpage
            ? `New or existing ${word} for ${onOneLine(subpage.name)}`
            : `New ${word}`
      }
      getHint={({ subpageIds }) =>
        subpage && subpageIds.includes(subpage.id) ? 'on this page' : undefined
      }
      className="w-90"
      onCancel={close}
      onPick={(concept) => {
        close();
        if (subpage && !concept.subpageIds.includes(subpage.id)) {
          subpageActions.putOn('concepts', [concept.id], subpage.id);
        }
        open(concept.id);
      }}
      onCreate={(title) => {
        const create = (blocks: DocBlock[]) => {
          const known = [...new Set([...topicIds, ...(template?.topicIds ?? [])])].filter((id) =>
            useEntities.getState().topics.has(id),
          );
          const concept = transact({ label: `Create ${word}` }, (tx) => {
            const created = createNewConcept(tx, {
              title,
              topicIds: known,
              subpageIds: subpage && tx.get('subpages', subpage.id) ? [subpage.id] : [],
            });
            // In the same step: a new one that was changed since could not be undone.
            if (!isEmptyDocument(blocks)) {
              updateConcepts(tx, [created.id], { documentId: documentIdFor(created.id) });
            }
            return created;
          });
          if (!isEmptyDocument(blocks)) createDocument(concept.id, blocks);
          toast({
            title: `Created “${concept.title}”`,
            action: { label: 'Undo', onClick: undoHandle() },
          });
          noteJustCreated(concept.id);
          setEditing(true);
          open(concept.id);
        };
        close();
        if (!template?.documentId) return create([]);
        copyText(template.documentId).then(create, (error: unknown) =>
          toast({ title: `“${title}” could not be created`, description: reasonOf(error) }),
        );
      }}
    />
  ));
}

/** A blank one, or one of the templates. Without templates there is nothing to choose. */
export function chooseNewConcept(anchor: PopupAnchor, options: NewConceptOptions): void {
  const templates = selectTemplates(useEntities.getState());
  if (templates.length === 0) return openNewConcept(options);
  openMenu(anchor, [
    { label: `Blank ${CONCEPT_WORDS.one}`, icon: File, onSelect: () => openNewConcept(options) },
    { type: 'separator' },
    { type: 'label', label: 'From a template' },
    ...templates.map((template) => ({
      label: template.name,
      icon: LayoutTemplate,
      onSelect: () => openNewConcept({ ...options, template }),
    })),
  ]);
}
