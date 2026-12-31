import { ChevronDown, ChevronRight, Ellipsis, Pencil, Plus, Workflow } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { renameDiagram, renameHeading, type Diagram, type Id, type Section } from '@/domain';
import { diagramInWords } from '@/features/documents';
import { copyLink } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { useReader } from './reading-view';
import { createSection, sectionMenu } from './section-actions';
import type { Go, TextAccess } from './text-access';

const STEP = 18;

interface OutlineProps {
  text: TextAccess;
  isEditing: boolean;
  sections: readonly Section[];
  diagrams: readonly Diagram[];
  presentId: Id | null;
  presentDiagramId: Id | null;
  onChoose: (sectionId: Id) => void;
  onGo: Go;
}

/** The headings to show, and whether there are others below them. */
function withoutFolded(sections: readonly Section[], folded: readonly Id[]) {
  let hiddenBelow = Infinity;
  return sections.flatMap((section, index) => {
    const { blockId, depth } = section;
    if (depth > hiddenBelow) return [];
    const hasParts = (sections[index + 1]?.depth ?? 0) > depth;
    hiddenBelow = hasParts && folded.includes(blockId) ? depth : Infinity;
    return [{ section, hasParts }];
  });
}

/** The headings of a text with their diagrams. They are changed here as well as in the text. */
export function Outline({
  text: access,
  isEditing,
  sections,
  diagrams,
  presentId,
  presentDiagramId,
  onChoose,
  onGo,
}: OutlineProps) {
  const folded = useReader((state) => state.foldedSections);
  const [renaming, setRenaming] = useState<Id | null>(null);
  /** Behind which section a new one is being named, or at the end. */
  const [adding, setAdding] = useState<{ id: Id | null } | null>(null);
  const present = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (presentId) present.current?.scrollIntoView({ block: 'nearest' });
  }, [presentId]);

  const rows = withoutFolded(sections, folded);
  const inSections = new Set(sections.flatMap(({ diagramIds }) => diagramIds));
  const diagramRow = (diagram: Diagram) => (
    <DiagramRow
      key={diagram.id}
      diagram={diagram}
      address={access.addressOf?.(diagram.id)}
      isPresent={diagram.id === presentDiagramId}
      onOpen={() => onGo(diagram.id)}
      isRenaming={renaming === diagram.id}
      onRename={isEditing && access.change ? () => setRenaming(diagram.id) : null}
      onRenamed={(name) =>
        access.change?.('Rename diagram', (blocks) => renameDiagram(blocks, diagram.id, name))
      }
      onDone={() => setRenaming(null)}
    />
  );
  /** The new section appears behind everything that belongs to the one before it. */
  const start = rows.findIndex(({ section }) => section.blockId === adding?.id);
  const depth = rows[start]?.section.depth ?? 0;
  const end = rows.findIndex(({ section }, index) => index > start && section.depth <= depth);
  const newBefore = start < 0 || end < 0 ? null : rows[end]!.section.blockId;
  const newRow = adding !== null && isEditing && (
    <li key="new" style={{ paddingLeft: depth * STEP + 30 }} className="py-1 pr-2 leading-5.5">
      <InlineEdit
        label="New heading"
        value=""
        placeholder="Name of the section"
        wrap
        autoFocus
        onCommit={(text) => onChoose(createSection(access, adding.id, text))}
        onDone={() => setAdding(null)}
      />
    </li>
  );

  return (
    <>
      <ul aria-label="Outline" className="-ml-1.5">
        {/* Those before the first heading. */}
        {diagrams.filter(({ id }) => !inSections.has(id)).map(diagramRow)}
        {rows.map(({ section, hasParts }) => {
          const { blockId, text, diagramIds } = section;
          const isFolded = folded.includes(blockId);
          const isPresent = blockId === presentId;
          const open = (anchor: PopupAnchor) =>
            openMenu(
              anchor,
              sectionMenu({
                text: access,
                section,
                isEditing,
                onRename: () => setRenaming(blockId),
                onAdd: () => setAdding({ id: blockId }),
                onGo,
              }),
            );
          return (
            <Fragment key={blockId}>
              {newBefore === blockId && newRow}
              <li style={{ paddingLeft: section.depth * STEP }}>
                <div
                  ref={isPresent ? present : undefined}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    open({ x: event.clientX, y: event.clientY });
                  }}
                  className="group flex items-start"
                >
                  <span className="flex w-5.5 shrink-0 pt-1">
                    {hasParts && (
                      <Toggle
                        label={`Below ${text}`}
                        isOpen={!isFolded}
                        onToggle={() =>
                          useReader.setState({
                            foldedSections: isFolded
                              ? folded.filter((id) => id !== blockId)
                              : [...folded, blockId],
                          })
                        }
                      />
                    )}
                  </span>
                  <div
                    className={cn(
                      'flex min-w-0 flex-1 items-start rounded-md',
                      isPresent ? 'bg-active' : 'hover:bg-hover',
                    )}
                  >
                    {renaming === blockId ? (
                      <div className="min-w-0 flex-1 px-2 py-1 leading-5.5">
                        <InlineEdit
                          label="Heading"
                          value={text}
                          required
                          wrap
                          autoFocus
                          onCommit={(next) =>
                            access.change?.('Rename heading', (blocks) =>
                              renameHeading(blocks, blockId, next),
                            )
                          }
                          onDone={() => setRenaming(null)}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-current={isPresent ? 'location' : undefined}
                        title={isEditing ? 'Double click to rename' : undefined}
                        onClick={() => onChoose(blockId)}
                        onDoubleClick={() => isEditing && setRenaming(blockId)}
                        onKeyDown={(event) => {
                          if (event.key === 'F2' && isEditing) setRenaming(blockId);
                        }}
                        className={cn(
                          'min-w-0 flex-1 px-2 py-1 text-left leading-5.5 wrap-anywhere',
                          isPresent && 'font-medium',
                          isPresent || section.depth === 0 ? 'text-fg' : 'text-fg-muted',
                        )}
                      >
                        {text}
                      </button>
                    )}
                    {isEditing && renaming !== blockId && (
                      <IconButton
                        icon={Ellipsis}
                        size="sm"
                        label={`Actions for ${text}`}
                        className="m-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
                        onClick={(event) => open(event.currentTarget)}
                      />
                    )}
                  </div>
                </div>
                {!isFolded && diagramIds.length > 0 && (
                  <ul>{diagrams.filter(({ id }) => diagramIds.includes(id)).map(diagramRow)}</ul>
                )}
              </li>
            </Fragment>
          );
        })}
        {newBefore === null && newRow}
      </ul>
      {sections.length === 0 && adding === null && (
        <p className="mb-1 px-2 text-fg-faint">The headings of the text appear here.</p>
      )}
      {isEditing && adding === null && (
        <button
          type="button"
          onClick={() => setAdding({ id: null })}
          className="mt-1 ml-4 flex h-7 items-center gap-1.5 rounded-md px-2 text-fg-faint hover:bg-hover hover:text-fg"
        >
          <Plus size={14} aria-hidden /> New section
        </button>
      )}
    </>
  );
}

function Toggle({
  label,
  isOpen,
  onToggle,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={isOpen}
      onClick={onToggle}
      className="flex size-5.5 shrink-0 items-center justify-center rounded-md text-fg-faint hover:bg-hover hover:text-fg"
    >
      <Chevron size={13} aria-hidden />
    </button>
  );
}

interface DiagramRowProps {
  diagram: Diagram;
  address: string | undefined;
  isPresent: boolean;
  isRenaming: boolean;
  onOpen: () => void;
  /** Null while the text is only read. */
  onRename: (() => void) | null;
  onRenamed: (name: string) => void;
  onDone: () => void;
}

/** A diagram with its layers, below the heading that it belongs to. */
function DiagramRow({
  diagram,
  address,
  isPresent,
  isRenaming,
  onOpen,
  onRename,
  onRenamed,
  onDone,
}: DiagramRowProps) {
  if (isRenaming) {
    return (
      <li className="mt-0.5 py-1 pr-2 pl-15.5 leading-5.5">
        <InlineEdit
          label="Name of the diagram"
          value={diagram.name || 'Diagram'}
          required
          autoFocus
          onCommit={onRenamed}
          onDone={onDone}
        />
      </li>
    );
  }
  return (
    <li className="mt-0.5 pl-9.5">
      <button
        type="button"
        aria-current={isPresent ? 'true' : undefined}
        title={onRename ? 'Double click to rename' : undefined}
        onClick={onOpen}
        onDoubleClick={() => onRename?.()}
        onKeyDown={(event) => {
          if (event.key === 'F2') onRename?.();
        }}
        onContextMenu={(event) => {
          const entries = [
            ...(onRename ? [{ label: 'Rename', icon: Pencil, onSelect: onRename }] : []),
            ...(address ? [copyLink(address)] : []),
          ];
          if (entries.length === 0) return;
          event.preventDefault();
          openMenu({ x: event.clientX, y: event.clientY }, entries);
        }}
        className={cn(
          'flex min-h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs',
          isPresent ? 'bg-accent-soft text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg',
        )}
      >
        <Workflow size={13} aria-hidden className="shrink-0 text-accent" />
        <span className="min-w-0 wrap-anywhere">{diagramInWords(diagram)}</span>
      </button>
    </li>
  );
}
