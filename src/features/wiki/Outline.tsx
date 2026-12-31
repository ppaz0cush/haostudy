import { ChevronDown, ChevronRight, Ellipsis, Plus, Workflow } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useWiki } from '@/data';
import { layersOf, type Article, type Diagram, type Id, type Section } from '@/domain';
import { layerCount } from '@/features/documents';
import { copyLink, routes, type ArticlePlace } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { createSection, renameSection, sectionMenu } from './section-actions';
import { useIsEditing, useReader } from './wiki-view';

const STEP = 18;

interface OutlineProps {
  article: Article;
  sections: readonly Section[];
  /** Those before the first heading. */
  firstDiagramIds: readonly Id[];
  /** Diagrams that no place in the text shows. */
  hidden: readonly Diagram[];
  presentId: Id | null;
  presentDiagramId: Id | null;
  onChoose: (sectionId: Id) => void;
  onGo: (place: ArticlePlace) => void;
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

/** The headings of an article with their diagrams. They are changed here as well as in the text. */
export function Outline({
  article,
  sections,
  firstDiagramIds,
  hidden,
  presentId,
  presentDiagramId,
  onChoose,
  onGo,
}: OutlineProps) {
  const articleId = article.id;
  const isEditing = useIsEditing();
  const folded = useReader((state) => state.foldedSections);
  const [renaming, setRenaming] = useState<Id | null>(null);
  /** Behind which section a new one is being named, or at the end. */
  const [adding, setAdding] = useState<{ id: Id | null } | null>(null);
  const present = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (presentId) present.current?.scrollIntoView({ block: 'nearest' });
  }, [presentId]);

  const rows = withoutFolded(sections, folded);
  const diagram = (diagramId: Id) => (
    <DiagramRow
      key={diagramId}
      id={diagramId}
      articleId={articleId}
      isPresent={diagramId === presentDiagramId}
      onOpen={() => onGo({ diagramId })}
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
        onCommit={(text) => onChoose(createSection(articleId, adding.id, text))}
        onDone={() => setAdding(null)}
      />
    </li>
  );

  return (
    <>
      <ul aria-label="Outline" className="-ml-1.5">
        {firstDiagramIds.map((id) => diagram(id))}
        {rows.map(({ section, hasParts }) => {
          const { blockId, text, diagramIds } = section;
          const isFolded = folded.includes(blockId);
          const isPresent = blockId === presentId;
          const open = (anchor: PopupAnchor) =>
            openMenu(
              anchor,
              sectionMenu({
                article,
                section,
                isEditing,
                hidden,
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
                          onCommit={(next) => renameSection(articleId, blockId, next)}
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
                  <ul>{diagramIds.map((id) => diagram(id))}</ul>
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
  id: Id;
  articleId: Id;
  isPresent: boolean;
  onOpen: () => void;
}

/** A diagram below the heading that it belongs to. */
function DiagramRow({ id, articleId, isPresent, onOpen }: DiagramRowProps) {
  const name = useWiki((state) => state.diagrams.get(id)?.name);
  const count = layersOf(useWiki((state) => state.layers).values(), id).length;
  if (name === undefined) return null;
  return (
    <li className="mt-0.5 pl-9.5">
      <button
        type="button"
        aria-current={isPresent ? 'true' : undefined}
        onClick={onOpen}
        onContextMenu={(event) => {
          event.preventDefault();
          openMenu({ x: event.clientX, y: event.clientY }, [
            copyLink(routes.article(articleId, { diagramId: id })),
          ]);
        }}
        className={cn(
          'flex min-h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs',
          isPresent ? 'bg-accent-soft text-fg' : 'text-fg-muted hover:bg-hover hover:text-fg',
        )}
      >
        <Workflow size={13} aria-hidden className="shrink-0 text-accent" />
        <span className="min-w-0 truncate">{name}</span>
        <span className="ml-auto shrink-0 text-fg-faint">{layerCount(count)}</span>
      </button>
    </li>
  );
}
